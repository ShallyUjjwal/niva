import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  MessageCircle, Send, Plus, Trash2, Pencil, CheckCircle2,
  RefreshCw, Clock, MapPin, ArrowLeft,
} from 'lucide-react';
import * as api from '../../lib/api';
import {
  connectLendSocket, disconnectLendSocket, lendSocketState,
  onLendConnect, onLendDisconnect, onLendMessage,
  joinLendConversation, leaveLendConversation, sendLendSocketMessage,
} from '../../lib/lendSocket';

// =============================================================================
// Neighbour Lend & Borrow — the community "Exchange" tab, backed entirely by
// /api/lend (real PostgreSQL rows). This replaced the old hardcoded
// noticeboard whose "Contact Neighbor" button only showed a placeholder note.
//
// What is real here:
//   • listings  created / edited / removed by their owner, scoped to the
//               member's society (server-enforced, not by this UI)
//   • requests "ask to borrow" → owner accepts or declines, requester cancels;
//               duplicate / cross-community / self requests are refused by
//               the API and surfaced here as plain error messages
//   • messages  one persistent 1:1 thread per (listing, requester), loaded
//               from the server. While the socket is live they arrive in
//               real time (Socket.IO, acked only after the row is stored);
//               if the connection drops, the component falls back to the
//               4s `since` cursor poll so the conversation keeps working.
//
// Privacy: only display names are ever shown — no phone numbers, addresses
// or email, and no "online" indicators are fabricated. Listing images are
// optional; when absent we render a neutral placeholder instead of a fake
// photo.
// =============================================================================

const STATUS_META = {
  available: { label: 'Available', cls: 'badge-success' },
  requested: { label: 'Requested', cls: 'badge-gold' },
  reserved: { label: 'Reserved', cls: 'badge-terracotta' },
  completed: { label: 'Completed', cls: 'badge-forest' },
};

const REQUEST_META = {
  pending: { label: 'Pending', cls: 'badge-gold' },
  accepted: { label: 'Accepted', cls: 'badge-success' },
  declined: { label: 'Declined', cls: 'badge-terracotta' },
  cancelled: { label: 'Cancelled', cls: 'badge-sage' },
};

const FILTERS = [
  ['all', 'All'],
  ['available', 'Available'],
  ['mine', 'Mine'],
];

// Real timestamps only — today shows a time, older days show date + time.
function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return time;
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

const errText = (err, fallback) => err?.message || fallback;

// Append incoming messages without ever duplicating one. Timestamps cross a
// ms-precision boundary (JS Date) while the database stores microseconds, so
// a `since` cursor can be marginally earlier than the newest row and the
// server may hand that row back repeatedly — keying by id makes the append
// idempotent regardless of clock precision.
function appendUnique(prev, incoming) {
  if (!incoming?.length) return prev;
  const seen = new Set(prev.map(m => m.id));
  const fresh = incoming.filter(m => m && !seen.has(m.id));
  return fresh.length ? [...prev, ...fresh] : prev;
}

export default function LendBorrowExchange({
  currentSociety, user, onRequireLogin, onOpenLocation, showToast,
}) {
  // ---- top-level view: listings grid vs. requests inbox -------------------
  const [tab, setTab] = useState('listings'); // 'listings' | 'requests'
  const [filter, setFilter] = useState('all'); // 'all' | 'available' | 'mine'

  // ---- listings -----------------------------------------------------------
  const [listings, setListings] = useState([]);
  const [society, setSociety] = useState(null);
  const [needsSociety, setNeedsSociety] = useState(false);
  const [loadingListings, setLoadingListings] = useState(true);
  const [listingsError, setListingsError] = useState(null);
  const [actionBusyId, setActionBusyId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // ---- composer (create / edit) ------------------------------------------
  const [composer, setComposer] = useState(null); // null | {} (new) | listing (edit)
  const [form, setForm] = useState({ title: '', description: '', imageUrl: '' });
  const [savingListing, setSavingListing] = useState(false);
  const [composerError, setComposerError] = useState(null);

  // ---- ask-to-borrow dialog ----------------------------------------------
  const [asking, setAsking] = useState(null); // listing being requested
  const [askMessage, setAskMessage] = useState('');
  const [askBusy, setAskBusy] = useState(false);

  // ---- requests inbox -----------------------------------------------------
  const [reqRole, setReqRole] = useState('incoming');
  const [requests, setRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [requestsError, setRequestsError] = useState(null);
  const [reqBusyId, setReqBusyId] = useState(null);

  // ---- conversation thread ------------------------------------------------
  const [activeConv, setActiveConv] = useState(null); // { id, listingTitle, otherName }
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(null); // failed send keeps the draft
  // 'live' | 'connecting' | 'offline' — drives the header badge, the choice
  // between socket push and polling, and the send path.
  const [connState, setConnState] = useState('offline');
  const cursorRef = useRef(null); // newest createdAt we have already shown
  const scrollRef = useRef(null);

  const societyId = currentSociety?.dbId || undefined;

  // -------------------------------------------------------------------------
  // Realtime connection — one socket for this screen, torn down on logout or
  // unmount. Sign-in flips `user` and re-runs this, which is also the moment
  // the JWT in api.js has been stored.
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!user) {
      disconnectLendSocket();
      setConnState('offline');
      return undefined;
    }
    const socket = connectLendSocket();
    if (!socket) {
      setConnState('offline');
      return undefined;
    }
    setConnState(lendSocketState());
    const offConnect = onLendConnect(() => setConnState('live'));
    const offDisconnect = onLendDisconnect(() => setConnState(lendSocketState()));
    return () => {
      offConnect();
      offDisconnect();
      disconnectLendSocket();
      setConnState('offline');
    };
  }, [user]);

  // -------------------------------------------------------------------------
  // Load listings (server scopes them to the member's society)
  // -------------------------------------------------------------------------
  const loadListings = useCallback(async () => {
    setLoadingListings(true);
    setListingsError(null);
    try {
      const res = await api.getLendListings({ societyId, filter });
      setListings(res.listings || []);
      setSociety(res.society || null);
      setNeedsSociety(!!res.needsSociety);
    } catch (err) {
      setListingsError(errText(err, 'Could not load listings.'));
    } finally {
      setLoadingListings(false);
    }
  }, [societyId, filter]);

  // Signed-out members must not fire an authenticated request (it would 401
  // and show a scary error); the moment they sign in, load their society's
  // listings.
  useEffect(() => {
    if (user) { loadListings(); }
    else {
      setListings([]);
      setListingsError(null);
      setLoadingListings(false);
    }
  }, [loadListings, user]);

  // -------------------------------------------------------------------------
  // Load requests (incoming = people asking me, outgoing = my asks)
  // -------------------------------------------------------------------------
  const loadRequests = useCallback(async (role = reqRole) => {
    setLoadingRequests(true);
    setRequestsError(null);
    try {
      const res = await api.getLendRequests(role);
      setRequests(res.requests || []);
    } catch (err) {
      setRequestsError(errText(err, 'Could not load requests.'));
    } finally {
      setLoadingRequests(false);
    }
  }, [reqRole]);

  useEffect(() => {
    if (tab === 'requests' && user) loadRequests(reqRole);
  }, [tab, reqRole, user, loadRequests]);

  // Advance the cursor only when a timestamp is genuinely newer: the DB
  // stores microseconds while JS Date keeps milliseconds, so a repeated row
  // must never push the cursor forward on every tick.
  const advanceCursor = useCallback((iso) => {
    if (iso && (!cursorRef.current || new Date(iso) > new Date(cursorRef.current))) {
      cursorRef.current = iso;
    }
  }, []);

  // Accepted send: append the server's stored row (id-keyed, so a race with
  // a broadcast copy of the same row cannot duplicate it).
  const receiveMessages = useCallback((incoming) => {
    if (!incoming?.length) return;
    setMessages(prev => appendUnique(prev, incoming));
    advanceCursor(incoming[incoming.length - 1].createdAt);
  }, [advanceCursor]);

  // -------------------------------------------------------------------------
  // Conversation: full history on open (loading / empty / error states).
  // -------------------------------------------------------------------------
  useEffect(() => {
    const convId = activeConv?.id;
    if (!convId) return undefined;
    let cancelled = false;
    cursorRef.current = null;
    setMessages([]);
    setDraft('');
    setSendError(null);
    setMessagesError(null);
    setLoadingMessages(true);

    api.getMessages(convId)
      .then((res) => {
        if (cancelled) return;
        const list = res.messages || [];
        setMessages(list);
        cursorRef.current = list.length ? list[list.length - 1].createdAt : null;
      })
      .catch((err) => {
        if (!cancelled) setMessagesError(errText(err, 'Could not load messages.'));
      })
      .finally(() => { if (!cancelled) setLoadingMessages(false); });

    return () => { cancelled = true; };
  }, [activeConv?.id]);

  // -------------------------------------------------------------------------
  // Realtime path: join the room (the server re-checks membership), listen
  // for broadcast rows, and pull anything missed across a disconnect using
  // the cursor — appendUnique makes that catch-up duplicate-proof.
  // -------------------------------------------------------------------------
  useEffect(() => {
    const convId = activeConv?.id;
    if (!convId || connState !== 'live') return undefined;
    let cancelled = false;

    joinLendConversation(convId).then((res) => {
      if (cancelled || !res?.ok) return;
      // Catch-up after a reconnect: whatever happened while we were away.
      return api.getMessages(convId, cursorRef.current || undefined)
        .then((r) => { if (!cancelled && r?.messages?.length) receiveMessages(r.messages); })
        .catch(() => { /* the poll fallback below covers this */ });
    });

    const offMessage = onLendMessage((evt) => {
      if (!evt || evt.conversationId !== convId || !evt.message) return;
      receiveMessages([evt.message]);
    });

    return () => {
      cancelled = true;
      offMessage();
      leaveLendConversation(convId);
    };
  }, [activeConv?.id, connState, receiveMessages]);

  // -------------------------------------------------------------------------
  // Fallback path: poll with the `since` cursor ONLY while the socket is not
  // live. On a healthy socket there is no polling traffic at all.
  // -------------------------------------------------------------------------
  useEffect(() => {
    const convId = activeConv?.id;
    if (!convId || connState === 'live') return undefined;
    let cancelled = false;

    const timer = setInterval(async () => {
      try {
        const res = await api.getMessages(convId, cursorRef.current || undefined);
        if (cancelled || !res?.messages?.length) return;
        receiveMessages(res.messages);
      } catch {
        // Transient poll failure: keep the history we have; the next tick
        // retries — never fake an error state on the thread.
      }
    }, 4000);

    return () => { cancelled = true; clearInterval(timer); };
  }, [activeConv?.id, connState, receiveMessages]);

  // Keep the newest message in view.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loadingMessages]);

  // Escape closes whichever dialog is open (same affordance as the app's
  // other modals).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (activeConv) setActiveConv(null);
      else if (asking) setAsking(null);
      else if (composer) setComposer(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeConv, asking, composer]);

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------
  const openComposer = (listing = null) => {
    setComposer(listing || {});
    setForm({
      title: listing?.title || '',
      description: listing?.description || '',
      imageUrl: listing?.imageUrl || '',
    });
    setComposerError(null);
  };

  const saveListing = async (e) => {
    e.preventDefault();
    const title = form.title.trim();
    if (title.length < 3) {
      setComposerError('Give the item a title of at least 3 characters.');
      return;
    }
    const payload = {
      title,
      description: form.description.trim() || null,
      imageUrl: form.imageUrl.trim() || null,
      ...(composer?.id ? {} : { societyId }),
    };
    setSavingListing(true);
    setComposerError(null);
    try {
      if (composer?.id) await api.updateLendListing(composer.id, payload);
      else await api.createLendListing(payload);
      setComposer(null);
      await loadListings();
      showToast(
        composer?.id ? 'Listing updated' : 'Item posted',
        composer?.id ? 'Your changes are live in the exchange.' : 'Neighbours in your society can see it now.',
        'success',
      );
    } catch (err) {
      setComposerError(errText(err, 'Could not save the listing.'));
    } finally {
      setSavingListing(false);
    }
  };

  const removeListing = async (id) => {
    setActionBusyId(id);
    try {
      await api.deleteLendListing(id);
      setConfirmDeleteId(null);
      await loadListings();
      showToast('Listing removed', 'The item is no longer visible to neighbours.', 'success');
    } catch (err) {
      showToast('Could not remove listing', errText(err, 'Please try again.'), 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const setListingStatus = async (id, status) => {
    setActionBusyId(id);
    try {
      await api.updateLendListing(id, { status });
      await loadListings();
      showToast(
        status === 'completed' ? 'Handover complete' : 'Item available again',
        status === 'completed'
          ? 'The item is marked as handed over.'
          : 'Neighbours can ask to borrow it once more.',
        'success',
      );
    } catch (err) {
      showToast('Could not update the item', errText(err, 'Please try again.'), 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const submitRequest = async (e) => {
    e.preventDefault();
    if (!asking) return;
    setAskBusy(true);
    try {
      await api.requestLendItem(asking.id, askMessage.trim() || undefined);
      setAsking(null);
      setAskMessage('');
      await loadListings();
      showToast('Request sent', `${asking.ownerName || 'Your neighbour'} will accept or decline.`, 'success');
    } catch (err) {
      showToast('Could not send request', errText(err, 'Please try again.'), 'error');
    } finally {
      setAskBusy(false);
    }
  };

  const runRequestAction = async (req, action) => {
    setReqBusyId(req.id);
    try {
      if (action === 'accept') await api.acceptLendRequest(req.id);
      else if (action === 'decline') await api.declineLendRequest(req.id);
      else await api.cancelLendRequest(req.id);
      await Promise.all([loadRequests(reqRole), loadListings()]);
      showToast(
        action === 'accept' ? 'Request accepted' : action === 'decline' ? 'Request declined' : 'Request cancelled',
        action === 'accept'
          ? 'The item is reserved for this neighbour — open the thread to arrange pickup.'
          : action === 'decline'
            ? 'The item goes back to the available pool.'
            : 'Your ask was withdrawn.',
        'success',
      );
    } catch (err) {
      showToast('Could not update the request', errText(err, 'Please try again.'), 'error');
      loadRequests(reqRole); // show the real current state after a 409 etc.
    } finally {
      setReqBusyId(null);
    }
  };

  // Send: socket when live (the ack means PostgreSQL already has the row),
  // REST otherwise. A failure NEVER clears the draft — the text stays in the
  // input with a Retry button, so nothing a neighbour typed is lost.
  const submitDraft = async () => {
    const body = draft.trim();
    if (!body || !activeConv || sending) return;
    setSending(true);
    setSendError(null);
    try {
      let msg;
      if (connState === 'live') {
        const res = await sendLendSocketMessage(activeConv.id, body);
        if (!res?.ok) throw new Error(res?.error || 'Message could not be sent.');
        msg = res.message;
      } else {
        msg = await api.sendLendMessage(activeConv.id, body);
      }
      receiveMessages([msg]);
      setDraft('');
    } catch (err) {
      setSendError(errText(err, 'Message not sent — check your connection and try again.'));
    } finally {
      setSending(false);
    }
  };

  const sendMessage = (e) => {
    e.preventDefault();
    submitDraft();
  };

  const openThread = (conv) => setActiveConv({
    id: conv.id,
    listingTitle: conv.listingTitle,
    otherName: conv.otherName,
  });

  // -------------------------------------------------------------------------
  // Signed-out state — listings and threads are account-scoped on the server,
  // so we ask for a login instead of showing fabricated content.
  // -------------------------------------------------------------------------
  if (!user) {
    return (
      <div className="card-base" style={{ padding: '36px 28px', textAlign: 'center' }}>
        <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
          Neighbor Lend &amp; Borrow
        </h3>
        <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', maxWidth: 460, margin: '0 auto 20px', lineHeight: 1.55 }}>
          Lend a tool, borrow a planter, or offer cuttings to the neighbours in your
          society. Sign in to see what is available and to post your own items.
        </p>
        <button className="btn btn-primary" onClick={onRequireLogin}>
          Sign in to continue
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* ============================ header ============================ */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.75rem', color: 'var(--color-forest)' }}>
            Neighbor Lend &amp; Borrow
          </h3>
          <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)' }}>
            Lend what you rarely use, borrow what you need — with the neighbours of{' '}
            <strong>{society?.name || currentSociety?.name || 'your society'}</strong>.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            className={`filter-chip ${tab === 'listings' ? 'active' : ''}`}
            style={{ fontSize: '0.8rem', padding: '6px 14px' }}
            onClick={() => setTab('listings')}
          >
            Browse
          </button>
          <button
            className={`filter-chip ${tab === 'requests' ? 'active' : ''}`}
            style={{ fontSize: '0.8rem', padding: '6px 14px' }}
            onClick={() => { setTab('requests'); setReqRole('incoming'); }}
          >
            Requests
          </button>
          <button className="btn btn-sage btn-sm" onClick={() => openComposer(null)}>
            <Plus size={14} /> Post an item
          </button>
        </div>
      </div>

      {/* ============================ listings ============================ */}
      {tab === 'listings' && (
        <div>
          <div style={{ display: 'flex', gap: '8px', marginBottom: '18px', flexWrap: 'wrap' }}>
            {FILTERS.map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`filter-chip ${filter === key ? 'active' : ''}`}
                style={{ fontSize: '0.8rem', padding: '6px 14px' }}
              >
                {label}
              </button>
            ))}
            <button
              className="filter-chip"
              style={{ fontSize: '0.8rem', padding: '6px 14px', marginLeft: 'auto' }}
              onClick={loadListings}
              disabled={loadingListings}
              aria-label="Refresh listings"
            >
              <RefreshCw size={12} style={{ verticalAlign: '-1px' }} /> Refresh
            </button>
          </div>

          {needsSociety && (
            <div className="card-base" style={{ padding: '28px', textAlign: 'center' }}>
              <MapPin size={22} style={{ color: 'var(--color-terracotta)', marginBottom: '8px' }} />
              <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: 'var(--color-forest)', marginBottom: '6px' }}>
                Choose your society first
              </h4>
              <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', marginBottom: '16px' }}>
                Lend &amp; Borrow works inside one residential community at a time, so we
                know which neighbours can meet for the handover.
              </p>
              <button className="btn btn-primary btn-sm" onClick={onOpenLocation}>
                Select location
              </button>
            </div>
          )}

          {listingsError && (
            <div role="alert" style={{ padding: '14px 16px', borderRadius: 'var(--radius-md)', background: '#fdecec', border: '1px solid #f2c2c2', color: '#8a2f2f', fontSize: '0.84rem', marginBottom: '16px' }}>
              {listingsError}{' '}
              <button onClick={loadListings} style={{ background: 'none', border: 'none', color: '#8a2f2f', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>
                Try again
              </button>
            </div>
          )}

          {loadingListings && (
            <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)', padding: '12px 0' }}>
              Loading listings…
            </p>
          )}

          {!loadingListings && !needsSociety && !listingsError && listings.length === 0 && (
            <div className="card-base" style={{ padding: '32px 24px', textAlign: 'center' }}>
              <p style={{ fontSize: '0.9rem', color: 'var(--color-charcoal)', fontWeight: 600, marginBottom: '6px' }}>
                {filter === 'mine'
                  ? 'You haven’t posted anything yet.'
                  : filter === 'available'
                    ? 'Nothing is available to borrow right now.'
                    : 'No items in your society yet.'}
              </p>
              <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', marginBottom: '16px' }}>
                Be the first — post a tool, pot or cutting your neighbours can use.
              </p>
              <button className="btn btn-sage btn-sm" onClick={() => openComposer(null)}>
                <Plus size={14} /> Post an item
              </button>
            </div>
          )}

          {!loadingListings && !needsSociety && listings.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))', gap: '24px' }}>
              {listings.map((item) => {
                const meta = STATUS_META[item.status] || STATUS_META.available;
                const mine = !!item.isMine;
                const askable = !mine && ['available', 'requested'].includes(item.status);
                const myAskPending = item.myRequestStatus === 'pending';
                const myAskAccepted = item.myRequestStatus === 'accepted';
                return (
                  <div key={item.id} className="card-base" style={{ padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ height: '170px', borderRadius: 'var(--radius-md)', overflow: 'hidden', marginBottom: '14px', position: 'relative', background: 'var(--color-forest-pale)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {item.imageUrl ? (
                          <img src={api.assetUrl(item.imageUrl)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <span style={{ fontSize: '2rem' }} aria-hidden="true">🌿</span>
                        )}
                        <span className={`badge ${meta.cls}`} style={{ position: 'absolute', top: '10px', left: '10px' }}>
                          {meta.label}
                        </span>
                        {mine && (
                          <span className="badge badge-glass" style={{ position: 'absolute', top: '10px', right: '10px' }}>
                            Yours
                          </span>
                        )}
                      </div>

                      <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: 'var(--color-forest)', lineHeight: '1.25' }}>
                        {item.title}
                      </h4>
                      {item.description && (
                        <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal)', marginTop: '6px', lineHeight: '1.4' }}>
                          {item.description}
                        </p>
                      )}

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', marginTop: '10px' }}>
                        <span>{mine ? 'You' : item.ownerName}</span>
                        <span aria-hidden="true">·</span>
                        <Clock size={11} />
                        <span>{fmtTime(item.createdAt)}</span>
                      </div>

                      {mine && item.incomingPending > 0 && (
                        <div style={{ marginTop: '10px', fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-terracotta)' }}>
                          {item.incomingPending} neighbour{item.incomingPending > 1 ? 's' : ''} waiting for your reply
                        </div>
                      )}

                      {myAskPending && (
                        <div style={{ marginTop: '10px', fontSize: '0.78rem', color: 'var(--color-charcoal-muted)' }}>
                          Your request is <strong>pending</strong> — {item.ownerName} will accept or decline.
                        </div>
                      )}
                      {myAskAccepted && (
                        <div style={{ marginTop: '10px', fontSize: '0.78rem', color: 'var(--color-forest)', fontWeight: 700 }}>
                          Reserved for you — open the thread to arrange the handover.
                        </div>
                      )}
                    </div>

                    <div style={{ paddingTop: '14px', borderTop: '1px solid var(--color-border)', marginTop: '14px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      {!mine && askable && !myAskPending && !myAskAccepted && (
                        <button
                          className="btn btn-sage btn-sm"
                          onClick={() => { setAsking(item); setAskMessage(''); }}
                        >
                          Ask to borrow
                        </button>
                      )}
                      {!mine && myAskPending && (
                        <button
                          className="btn btn-ghost btn-sm"
                          disabled={actionBusyId === item.id}
                          onClick={() => item.myRequestId && runRequestAction({ id: item.myRequestId }, 'cancel')}
                        >
                          {actionBusyId === item.id ? 'Cancelling…' : 'Cancel request'}
                        </button>
                      )}
                      {item.conversationId && (
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => openThread({
                            id: item.conversationId,
                            listingTitle: item.title,
                            otherName: mine ? 'your neighbour' : item.ownerName,
                          })}
                        >
                          <MessageCircle size={14} /> Messages
                        </button>
                      )}

                      {mine && (
                        <>
                          {item.status === 'reserved' && (
                            <>
                              <button
                                className="btn btn-sage btn-sm"
                                disabled={actionBusyId === item.id}
                                onClick={() => setListingStatus(item.id, 'completed')}
                              >
                                <CheckCircle2 size={14} /> {actionBusyId === item.id ? 'Saving…' : 'Handed over'}
                              </button>
                              <button
                                className="btn btn-ghost btn-sm"
                                disabled={actionBusyId === item.id}
                                onClick={() => setListingStatus(item.id, 'available')}
                              >
                                Release
                              </button>
                            </>
                          )}
                          <button className="btn btn-ghost btn-sm" onClick={() => openComposer(item)}>
                            <Pencil size={13} /> Edit
                          </button>
                          {confirmDeleteId === item.id ? (
                            <button
                              className="btn btn-terracotta btn-sm"
                              disabled={actionBusyId === item.id}
                              onClick={() => removeListing(item.id)}
                            >
                              {actionBusyId === item.id ? 'Removing…' : 'Confirm remove?'}
                            </button>
                          ) : (
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => setConfirmDeleteId(item.id)}
                              aria-label={`Remove ${item.title}`}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                          {confirmDeleteId === item.id && (
                            <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDeleteId(null)}>
                              Keep
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================ requests ============================ */}
      {tab === 'requests' && (
        <div>
          <div style={{ display: 'flex', gap: '8px', marginBottom: '18px', flexWrap: 'wrap', alignItems: 'center' }}>
            {[['incoming', 'Asks on my items'], ['outgoing', 'My requests']].map(([key, label]) => (
              <button
                key={key}
                onClick={() => setReqRole(key)}
                className={`filter-chip ${reqRole === key ? 'active' : ''}`}
                style={{ fontSize: '0.8rem', padding: '6px 14px' }}
              >
                {label}
              </button>
            ))}
            <button
              className="filter-chip"
              style={{ fontSize: '0.8rem', padding: '6px 14px', marginLeft: 'auto' }}
              onClick={() => loadRequests(reqRole)}
              disabled={loadingRequests}
              aria-label="Refresh requests"
            >
              <RefreshCw size={12} style={{ verticalAlign: '-1px' }} /> Refresh
            </button>
          </div>

          {requestsError && (
            <div role="alert" style={{ padding: '14px 16px', borderRadius: 'var(--radius-md)', background: '#fdecec', border: '1px solid #f2c2c2', color: '#8a2f2f', fontSize: '0.84rem', marginBottom: '16px' }}>
              {requestsError}
            </div>
          )}

          {loadingRequests && (
            <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)' }}>Loading requests…</p>
          )}

          {!loadingRequests && !requestsError && requests.length === 0 && (
            <div className="card-base" style={{ padding: '28px 24px', textAlign: 'center' }}>
              <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal)' }}>
                {reqRole === 'incoming'
                  ? 'No one has asked to borrow your items yet.'
                  : 'You haven’t asked for anything yet — browse the exchange and send a request.'}
              </p>
            </div>
          )}

          {!loadingRequests && requests.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {requests.map((req) => {
                const meta = REQUEST_META[req.status] || REQUEST_META.pending;
                const isPending = req.status === 'pending';
                return (
                  <div key={req.id} className="card-base" style={{ padding: '18px 20px', display: 'flex', justifyContent: 'space-between', gap: '14px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.05rem', color: 'var(--color-forest)' }}>
                          {req.listingTitle}
                        </strong>
                        <span className={`badge ${meta.cls}`}>{meta.label}</span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '4px' }}>
                        {reqRole === 'incoming' ? req.requesterName : `Owner: ${req.ownerName}`}
                        {' · '}{fmtTime(req.createdAt)}
                        {req.listingStatus && ` · item is ${STATUS_META[req.listingStatus]?.label?.toLowerCase() || req.listingStatus}`}
                      </div>
                      {req.message && (
                        <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal)', marginTop: '8px', lineHeight: 1.45 }}>
                          “{req.message}”
                        </p>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {reqRole === 'incoming' && isPending && (
                        <>
                          <button
                            className="btn btn-primary btn-sm"
                            disabled={reqBusyId === req.id}
                            onClick={() => runRequestAction(req, 'accept')}
                          >
                            {reqBusyId === req.id ? 'Working…' : 'Accept'}
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            disabled={reqBusyId === req.id}
                            onClick={() => runRequestAction(req, 'decline')}
                          >
                            Decline
                          </button>
                        </>
                      )}
                      {reqRole === 'outgoing' && (isPending || req.status === 'accepted') && (
                        <button
                          className="btn btn-ghost btn-sm"
                          disabled={reqBusyId === req.id}
                          onClick={() => runRequestAction(req, 'cancel')}
                        >
                          {reqBusyId === req.id ? 'Working…' : req.status === 'accepted' ? 'Cancel reservation' : 'Cancel request'}
                        </button>
                      )}
                      {req.conversationId && (
                        <button
                          className="btn btn-sage btn-sm"
                          onClick={() => openThread({
                            id: req.conversationId,
                            listingTitle: req.listingTitle,
                            otherName: reqRole === 'incoming' ? req.requesterName : req.ownerName,
                          })}
                        >
                          <MessageCircle size={14} /> Open thread
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ======================= composer (new / edit) ======================= */}
      {composer && (
        <div className="modal-overlay" onClick={() => setComposer(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px' }}>
            <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)' }}>
                {composer.id ? 'Edit your listing' : 'Post an item to your society'}
              </h3>
              <button onClick={() => setComposer(null)} style={{ padding: 0 }} aria-label="Close">✕</button>
            </div>

            <form onSubmit={saveListing} style={{ padding: '24px' }}>
              <label className="form-label" htmlFor="lend-title">What are you lending or offering?</label>
              <input
                id="lend-title"
                className="form-input"
                value={form.title}
                onChange={(e) => setForm(f => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Cordless drill, 3 terracotta pots, pothos cuttings"
                maxLength={120}
                autoFocus
                style={{ marginBottom: '14px' }}
              />

              <label className="form-label" htmlFor="lend-desc">Details (optional)</label>
              <textarea
                id="lend-desc"
                rows="3"
                value={form.description}
                onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))}
                placeholder="Condition, pickup timing, what you'd like in return…"
                maxLength={1000}
                style={{ width: '100%', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', fontSize: '0.88rem', outline: 'none', marginBottom: '14px' }}
              />

              <label className="form-label" htmlFor="lend-image">Photo URL (optional)</label>
              <input
                id="lend-image"
                className="form-input"
                value={form.imageUrl}
                onChange={(e) => setForm(f => ({ ...f, imageUrl: e.target.value }))}
                placeholder="https://…"
                style={{ marginBottom: '6px' }}
              />
              <p style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)', marginBottom: '16px' }}>
                Only http(s) links are accepted. Without one, your item shows a plain placeholder.
              </p>

              {composerError && (
                <div role="alert" style={{ padding: '10px 12px', borderRadius: 'var(--radius-sm)', background: '#fdecec', border: '1px solid #f2c2c2', color: '#8a2f2f', fontSize: '0.8rem', marginBottom: '14px' }}>
                  {composerError}
                </div>
              )}

              <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={savingListing}>
                {savingListing ? 'Saving…' : composer.id ? 'Save changes' : 'Post to the exchange 🌿'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ======================= ask to borrow dialog ======================= */}
      {asking && (
        <div className="modal-overlay" onClick={() => setAsking(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '460px' }}>
            <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: 'var(--color-forest)' }}>
                Ask to borrow
              </h3>
              <button onClick={() => setAsking(null)} style={{ padding: 0 }} aria-label="Close">✕</button>
            </div>

            <form onSubmit={submitRequest} style={{ padding: '24px' }}>
              <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal)', marginBottom: '14px', lineHeight: 1.5 }}>
                Sending a request for <strong>{asking.title}</strong> to{' '}
                <strong>{asking.ownerName}</strong>. You can arrange the handover in the
                message thread that opens automatically.
              </p>

              <label className="form-label" htmlFor="ask-msg">Message (optional)</label>
              <textarea
                id="ask-msg"
                rows="3"
                value={askMessage}
                onChange={(e) => setAskMessage(e.target.value)}
                placeholder="Hi! Could I borrow this on the weekend? I'll pick it up from the lobby."
                maxLength={500}
                autoFocus
                style={{ width: '100%', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', fontSize: '0.88rem', outline: 'none', marginBottom: '16px' }}
              />

              <div style={{ display: 'flex', gap: '10px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setAsking(null)} style={{ flex: 1, justifyContent: 'center' }}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={askBusy} style={{ flex: 1, justifyContent: 'center' }}>
                  {askBusy ? 'Sending…' : 'Send request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================= conversation ========================= */}
      {activeConv && (
        <div className="modal-overlay" onClick={() => setActiveConv(null)}>
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '560px', display: 'flex', flexDirection: 'column', maxHeight: '80vh' }}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button onClick={() => setActiveConv(null)} style={{ padding: 0 }} aria-label="Back to exchange">
                <ArrowLeft size={18} />
              </button>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem', color: 'var(--color-forest)', lineHeight: 1.2 }}>
                  {activeConv.listingTitle}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)' }}>
                  Conversation with {activeConv.otherName}
                </div>
              </div>
              {/* Honest connection state — never an "online" claim about the
                  other person, only about this device's own link. */}
              <span
                title={connState === 'live'
                  ? 'New messages arrive instantly'
                  : 'Falling back to periodic refresh'}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '5px',
                  fontSize: '0.68rem', fontWeight: 700, whiteSpace: 'nowrap',
                  color: connState === 'live' ? 'var(--color-forest)' : 'var(--color-charcoal-muted)',
                  border: '1px solid var(--color-border)', borderRadius: 'var(--radius-pill, 999px)',
                  padding: '3px 9px', background: 'var(--bg-surface-subtle)',
                }}
              >
                <span aria-hidden="true" style={{
                  width: 7, height: 7, borderRadius: '50%', display: 'inline-block',
                  background: connState === 'live' ? 'var(--color-sage, #7c9a6d)' : '#c9a227',
                }} />
                {connState === 'live' ? 'Live' : connState === 'connecting' ? 'Reconnecting…' : 'Polling'}
              </span>
            </div>

            <div
              ref={scrollRef}
              style={{ flex: 1, overflowY: 'auto', padding: '18px 20px', minHeight: '240px', maxHeight: '46vh', background: 'var(--bg-surface-subtle)' }}
            >
              {loadingMessages && (
                <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', textAlign: 'center' }}>
                  Loading messages…
                </p>
              )}

              {messagesError && (
                <div role="alert" style={{ padding: '10px 12px', borderRadius: 'var(--radius-sm)', background: '#fdecec', border: '1px solid #f2c2c2', color: '#8a2f2f', fontSize: '0.8rem', marginBottom: '10px' }}>
                  {messagesError}
                </div>
              )}

              {!loadingMessages && !messagesError && messages.length === 0 && (
                <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', textAlign: 'center', paddingTop: '32px' }}>
                  No messages yet — say hello and arrange the handover.
                </p>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: m.isMine ? 'flex-end' : 'flex-start',
                      maxWidth: '78%',
                      padding: '8px 12px',
                      borderRadius: 'var(--radius-md)',
                      background: m.isMine ? 'var(--color-forest)' : 'var(--color-white, #fff)',
                      color: m.isMine ? '#fff' : 'var(--color-charcoal)',
                      border: m.isMine ? 'none' : '1px solid var(--color-border)',
                    }}
                  >
                    <div style={{ fontSize: '0.86rem', lineHeight: 1.45, wordBreak: 'break-word' }}>{m.body}</div>
                    <div style={{ fontSize: '0.66rem', opacity: 0.75, marginTop: '3px', textAlign: 'right' }}>
                      {m.isMine ? 'You' : m.senderName} · {fmtTime(m.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {sendError && (
              <div role="alert" style={{
                display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap',
                padding: '8px 16px', background: '#fdecec', borderTop: '1px solid #f2c2c2',
                fontSize: '0.78rem', color: '#8a2f2f',
              }}>
                <span>{sendError}</span>
                <button
                  type="button"
                  className="btn btn-terracotta btn-sm"
                  onClick={submitDraft}
                  disabled={sending || !draft.trim()}
                  style={{ marginLeft: 'auto' }}
                >
                  Retry
                </button>
              </div>
            )}

            <form onSubmit={sendMessage} style={{ display: 'flex', gap: '8px', padding: '14px 16px', borderTop: '1px solid var(--color-border)' }}>
              <input
                className="form-input"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write a message…"
                maxLength={1000}
                aria-label="Message"
                style={{ flex: 1 }}
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={sending || !draft.trim()}
                style={{ alignSelf: 'center' }}
              >
                {sending ? 'Sending…' : <Send size={15} />}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
