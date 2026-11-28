import React, { useState, useEffect, useCallback } from 'react';
import { useGarden } from '../../context/GardenContext';
import { GARDEN_INSPO_LOOKBOOKS } from '../../data/mockData';
import * as api from '../../lib/api';
import LendBorrowExchange from './LendBorrowExchange';
import {
  Heart, MessageCircle, Share2, Sparkles, Building, Camera, Tag,
  Trophy, Send, ArrowUpRight, Bookmark, ShoppingBag,
} from 'lucide-react';

// Community = the single social home of NIVA (per IA): Community Feed
// (stories), Inspiration (its own tab — also folds in the curated Garden
// Lookbooks, so there is exactly one Inspiration destination in the app),
// Plant Care / Tips, Questions, Discussions (society), Exchange + Challenges
// stay as community features. Feed posts persist to the backend
// (community_posts); likes and comments are real and per-user. The Exchange
// tab (Lend & Borrow) is real server state too: listings, requests and 1:1
// message threads come from /api/lend (PostgreSQL), scoped to the member's
// society. Society RSVP/route and Challenges keep their local interactions.

// Shared category filter for the unified Community + Inspiration page.
const INSPO_CATEGORIES = ['All', 'Plants', 'Seeds', 'Pots', 'Gardens'];

// Best-effort categorization from free-text tags/dimensions/style — content
// here (posts + curated lookbooks) was never authored against a fixed
// taxonomy, so this is a heuristic filter, not a persisted classification.
// Word-bounded so "Golden Pothos" does not count as a pot, and rooftop/
// deck/courtyard count as garden spaces.
function guessCategory(text) {
  const t = (text || '').toLowerCase();
  if (/\bseed|\bsow|germinat/.test(t)) return 'Seeds';
  if (/\bpots?\b|\bpotting|\bplanter|\bterracotta/.test(t)) return 'Pots';
  if (/\bbalcon|\bterrace|\brooftop|\bgarden|\byard|\boutdoor|\bdeck|\bcourtyard/.test(t)) return 'Gardens';
  return 'Plants';
}

export default function CommunityView() {
  const { currentSociety, currentCity, setIsLocationModalOpen, showToast, user, setIsAuthModalOpen, setAuthModalMode, setActivePlantId, setSelectedInspoModal, wishlist, toggleWishlist } = useGarden();

  const [activeTabSub, setActiveTabSub] = useState('feed'); // 'feed' | 'inspiration' | 'tips' | 'society' | 'exchange' | 'qa' | 'challenges'
  const [inspoFilter, setInspoFilter] = useState('All');
  // Local-only community actions (RSVP/route/contact) show their state on the
  // card itself instead of firing a notification over the page.
  const [localActions, setLocalActions] = useState({});
  const toggleLocalAction = (key) => setLocalActions(prev => ({ ...prev, [key]: !prev[key] }));
  // Copy-link feedback lives on the share button itself ("Copied") instead of
  // firing a toast over the feed.
  const [copiedPostId, setCopiedPostId] = useState(null);
  const copyPostLink = (postId) => {
    const url = `${window.location.origin}${window.location.pathname}#/community`;
    navigator.clipboard?.writeText(url).then(
      () => {
        setCopiedPostId(postId);
        setTimeout(() => setCopiedPostId(prev => (prev === postId ? null : prev)), 2000);
      },
      () => { /* clipboard blocked — nothing to announce */ },
    );
  };

  // A tapped plant tag opens that species' product page. Tag text is a
  // display name ("Calathea Medallion"), so resolve it to a catalog plant
  // by name match first, then fall back to a keyword search.
  const openPlantTag = useCallback(async (tag) => {
    if (!tag) return;
    try {
      const res = await api.browsePlants({ search: tag, pageSize: 8 });
      const plants = res.plants || [];
      const lower = tag.toLowerCase();
      const exact = plants.find(p => (p.name || '').toLowerCase() === lower)
        || plants.find(p => (p.name || '').toLowerCase().includes(lower))
        || plants[0];
      if (exact) {
        setActivePlantId(exact.id);
        return;
      }
      showToast('Plant not in catalog', `We couldn't find "${tag}" in the shop yet.`, 'info');
    } catch {
      showToast('Something went wrong', 'Could not open that plant right now.', 'error');
    }
  }, [setActivePlantId, showToast]);

  // Exchange (Lend & Borrow) is real server state now — listings, requests
  // and neighbour message threads live in PostgreSQL behind /api/lend and are
  // rendered by LendBorrowExchange. No local noticeboard data remains here.

  // ------- Feed state (real backend) -------
  const [posts, setPosts] = useState([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [postsError, setPostsError] = useState(null);
  const [newCommentText, setNewCommentText] = useState({});
  const [isNewPostModalOpen, setIsNewPostModalOpen] = useState(false);
  const [newPostCaption, setNewPostCaption] = useState('');
  const [newPostKind, setNewPostKind] = useState('story');
  const [postingBusy, setPostingBusy] = useState(false);
  const [newQuestion, setNewQuestion] = useState('');
  const [questionBusy, setQuestionBusy] = useState(false);

  // Escape dismisses the post composer — same affordance as the ✕/backdrop.
  useEffect(() => {
    if (!isNewPostModalOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') setIsNewPostModalOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isNewPostModalOpen]);

  const loadPosts = useCallback(() => {
    setLoadingPosts(true);
    setPostsError(null);
    api.getCommunityPosts()
      .then(setPosts)
      .catch(err => setPostsError(err.message || 'Could not load the feed.'))
      .finally(() => setLoadingPosts(false));
  }, []);

  useEffect(() => { loadPosts(); }, [loadPosts]);

  const requireLogin = () => {
    // The auth modal is the feedback — no toast.
    setAuthModalMode('login');
    setIsAuthModalOpen(true);
  };

  // Like toggle — optimistic, reverts on failure.
  const handleLikePost = async (post) => {
    if (!user) return requireLogin('Liking posts');
    const wasLiked = post.isLiked;
    setPosts(prev => prev.map(p => p.id === post.id ? {
      ...p, isLiked: !wasLiked, likesCount: p.likesCount + (wasLiked ? -1 : 1),
    } : p));
    try { await api.likeCommunityPost(post.id); }
    catch { setPosts(prev => prev.map(p => p.id === post.id ? {
      ...p, isLiked: wasLiked, likesCount: post.likesCount,
    } : p)); showToast('Could not save that', 'Please try again.', 'error'); }
  };

  // Add comment — real persistence.
  const handleAddComment = async (post) => {
    if (!user) return requireLogin('Commenting');
    const text = (newCommentText[post.id] || '').trim();
    if (!text) return;
    setNewCommentText(prev => ({ ...prev, [post.id]: '' }));
    try {
      const res = await api.commentOnCommunityPost(post.id, text);
      // The comment appears in the thread immediately.
      setPosts(prev => prev.map(p => p.id === post.id
        ? { ...p, comments: res.comments, commentsCount: res.comments.length }
        : p));
    } catch (err) {
      setNewCommentText(prev => ({ ...prev, [post.id]: text }));
      showToast('Could not comment', err.message, 'error');
    }
  };

  // Create post — real persistence, respects the active tab's kind.
  const handleCreatePost = async (e) => {
    e.preventDefault();
    if (!newPostCaption.trim()) return;
    setPostingBusy(true);
    try {
      const kind = newPostKind === 'inspiration' && activeTabSub === 'feed' ? 'inspiration' : newPostKind;
      const created = await api.createCommunityPost({ kind, caption: newPostCaption.trim() });
      setPosts(prev => [created, ...prev]);
      setNewPostCaption('');
      setIsNewPostModalOpen(false);
      // The new post is already at the top of the feed.
    } catch (err) {
      showToast('Could not post', err.message, 'error');
    } finally { setPostingBusy(false); }
  };

  // Ask a Plant Doctor — posts a real "question" kind post to the same feed.
  const submitQuestion = async (e) => {
    e.preventDefault();
    if (!user) return requireLogin('Asking questions');
    const text = newQuestion.trim();
    if (!text) return;
    setQuestionBusy(true);
    try {
      const created = await api.createCommunityPost({ kind: 'question', caption: text });
      setPosts(prev => [created, ...prev]);
      setNewQuestion('');
      // The question is already at the top of the feed.
    } catch (err) {
      showToast('Could not post your question', err.message, 'error');
    } finally { setQuestionBusy(false); }
  };

  return (
    <div style={{ padding: '24px 0 60px 0' }}>
      <div className="container" style={{ maxWidth: '1080px' }}>
        
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '28px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-terracotta)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Urban Social Commerce
            </span>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.4rem', color: 'var(--color-forest)', lineHeight: '1.15', marginTop: '4px' }}>
              The Plant Lovers Circle
            </h1>
            <p style={{ fontSize: '0.9rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
              Share balcony transformations, ask plant doctors questions, and swap cuttings with society neighbors.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              onClick={() => setIsNewPostModalOpen(true)}
              className="btn btn-primary"
            >
              <Camera size={16} /> Share Balcony Setup
            </button>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px', marginBottom: '28px', overflowX: 'auto' }}>
          <button
            onClick={() => setActiveTabSub('feed')}
            className={`filter-chip ${activeTabSub === 'feed' ? 'active' : ''}`}
          >
            📸 For You
          </button>

          <button
            onClick={() => setActiveTabSub('inspiration')}
            className={`filter-chip ${activeTabSub === 'inspiration' ? 'active' : ''}`}
          >
            ✨ Inspiration
          </button>

          <button
            onClick={() => setActiveTabSub('society')}
            className={`filter-chip ${activeTabSub === 'society' ? 'active' : ''}`}
          >
            🏢 {currentSociety.name.split(',')[0]} Club
          </button>

          <button
            onClick={() => setActiveTabSub('exchange')}
            className={`filter-chip ${activeTabSub === 'exchange' ? 'active' : ''}`}
          >
            🌿 Lend &amp; Borrow
          </button>

          <button
            onClick={() => setActiveTabSub('qa')}
            className={`filter-chip ${activeTabSub === 'qa' ? 'active' : ''}`}
          >
            ❓ Plant Q&A & Doctor
          </button>

          <button
            onClick={() => setActiveTabSub('challenges')}
            className={`filter-chip ${activeTabSub === 'challenges' ? 'active' : ''}`}
          >
            🏆 Community Challenges
          </button>
        </div>

        {/* =========================================================================
            TAB 1: INSTAGRAM-STYLE COMMUNITY FEED (Spec #18 & #19)
           ========================================================================= */}
        {activeTabSub === 'feed' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 0.8fr', gap: '32px' }} className="feed-layout-grid">
            
            {/* Main Feed Column */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
              {loadingPosts && (
                <div className="card-base" style={{ padding: 40, textAlign: 'center', color: 'var(--color-charcoal-muted)' }}>
                  Loading the feed…
                </div>
              )}
              {postsError && (
                <div className="card-base" style={{ padding: 40, textAlign: 'center' }}>
                  <p style={{ color: 'var(--color-charcoal-muted)', margin: '0 0 12px' }}>{postsError}</p>
                  <button className="btn btn-primary btn-sm" onClick={loadPosts}>Retry</button>
                </div>
              )}
              {!loadingPosts && !postsError && posts.length === 0 && (
                <div className="card-base" style={{ padding: 40, textAlign: 'center' }}>
                  <p style={{ fontWeight: 700, color: 'var(--color-forest)', margin: '0 0 6px' }}>The feed is quiet</p>
                  <p style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.88rem', margin: 0 }}>Share the first balcony photo and get things growing.</p>
                </div>
              )}
              {posts.map(post => (
                <article
                  key={post.id}
                  className="card-base"
                  style={{ overflow: 'hidden', padding: 0 }}
                >
                  {/* Author Header */}
                  <div style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{
                        width: 42, height: 42, borderRadius: '50%', overflow: 'hidden',
                        background: 'var(--color-forest-pale)', display: 'flex', alignItems: 'center',
                        justifyContent: 'center', fontWeight: 800, color: 'var(--color-forest)', fontSize: 14,
                      }}>
                        {(post.authorName || '?').split(' ').map(w => w[0]).slice(0, 2).join('')}
                      </div>
                      <div>
                        <div style={{ fontWeight: '700', fontSize: '0.92rem', color: 'var(--color-forest)' }}>
                          {post.authorName}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)' }}>
                          @{post.authorHandle} • {new Date(post.createdAt).toLocaleDateString('en-IN')}
                        </div>
                      </div>
                    </div>

                    {post.kind !== 'story' && (
                      <span className="badge badge-sage" style={{ fontSize: '0.72rem', textTransform: 'capitalize' }}>
                        {post.kind}
                      </span>
                    )}
                  </div>

                  {/* Big Image */}
                  {post.imageUrl && (
                    <div style={{ position: 'relative', minHeight: '280px', maxHeight: '480px', background: '#000' }}>
                      <img
                        src={api.assetUrl(post.imageUrl)}
                        alt={post.caption}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />

                      {/* Tagged Species pill on photo — tap to open the plant's product page */}
                      <div style={{ position: 'absolute', bottom: '14px', left: '14px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {(post.plantTags || []).map((tag, idx) => (
                          <button
                            key={idx}
                            onClick={() => openPlantTag(tag)}
                            className="badge badge-glass"
                            style={{ fontSize: '0.72rem', cursor: 'pointer', border: '1px solid rgba(24,58,42,0.18)', gap: '4px' }}
                            title={`View ${tag} in the shop`}
                          >
                            <Tag size={11} color="var(--color-forest)" /> {tag}
                            <ArrowUpRight size={11} color="var(--color-forest)" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Actions & Caption */}
                  <div style={{ padding: '20px' }}>
                    {/* Action buttons */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <button
                          onClick={() => handleLikePost(post)}
                          style={{ display: 'flex', alignItems: 'center', gap: '6px', color: post.isLiked ? '#E63946' : 'var(--color-charcoal)', fontWeight: '700', fontSize: '0.88rem' }}
                        >
                          <Heart size={20} fill={post.isLiked ? '#E63946' : 'none'} color={post.isLiked ? '#E63946' : 'var(--color-charcoal)'} />
                          <span>{post.likesCount}</span>
                        </button>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--color-charcoal-muted)', fontSize: '0.88rem' }}>
                          <MessageCircle size={20} />
                          <span>{(post.comments || []).length}</span>
                        </div>
                      </div>

                      <button
                        onClick={() => copyPostLink(post.id)}
                        aria-label={copiedPostId === post.id ? 'Link copied' : 'Copy post link'}
                        style={{
                          color: copiedPostId === post.id ? 'var(--color-forest)' : 'var(--color-charcoal-light)',
                          display: 'flex', alignItems: 'center', gap: '4px',
                        }}
                      >
                        <Share2 size={18} />
                        <span aria-live="polite" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                          {copiedPostId === post.id ? 'Copied' : ''}
                        </span>
                      </button>
                    </div>

                    {/* Caption */}
                    <p style={{ fontSize: '0.9rem', color: 'var(--color-charcoal)', lineHeight: '1.45', marginBottom: '10px' }}>
                      <strong>@{post.authorHandle}</strong> {post.caption}
                    </p>

                    {/* Hash Tags */}
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '14px' }}>
                      {post.tags?.map((ht, idx) => (
                        <span key={idx} style={{ fontSize: '0.78rem', color: 'var(--color-terracotta)', fontWeight: '600' }}>
                          {ht}
                        </span>
                      ))}
                    </div>

                    {/* Comments List */}
                    {post.comments && post.comments.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', background: 'var(--bg-surface-subtle)', padding: '10px 14px', borderRadius: 'var(--radius-sm)', marginBottom: '14px' }}>
                        {post.comments.map((c, idx) => (
                          <div key={idx} style={{ fontSize: '0.8rem', color: 'var(--color-charcoal)' }}>
                            <strong style={{ color: 'var(--color-forest)' }}>@{c.user}</strong> {c.text}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Add comment input */}
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <input
                        type="text"
                        value={newCommentText[post.id] || ''}
                        onChange={(e) => setNewCommentText({ ...newCommentText, [post.id]: e.target.value })}
                        placeholder="Add a congratulatory note or question..."
                        style={{
                          flex: 1,
                          padding: '8px 12px',
                          borderRadius: 'var(--radius-full)',
                          border: '1px solid var(--color-border)',
                          fontSize: '0.82rem',
                          outline: 'none'
                        }}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleAddComment(post); }}
                      />
                      <button
                        onClick={() => handleAddComment(post)}
                        className="btn btn-sage btn-sm"
                        style={{ padding: '8px 14px' }}
                      >
                        <Send size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {/* Sidebar Column: Society Spotlight & Challenges */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              
              {/* Society Spotlight Card */}
              <div style={{
                background: 'var(--bg-surface)',
                borderRadius: 'var(--radius-lg)',
                padding: '24px',
                border: '1px solid var(--color-border)',
                boxShadow: 'var(--shadow-sm)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <span className="badge badge-forest">Your Resident Club</span>
                  <button onClick={() => setIsLocationModalOpen(true)} style={{ fontSize: '0.74rem', color: 'var(--color-terracotta)', fontWeight: '700' }}>
                    Change
                  </button>
                </div>

                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: 'var(--color-forest)', marginBottom: '6px' }}>
                  {currentSociety.name}
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', marginBottom: '16px' }}>
                  Neighbors sharing balcony updates and plant swaps.
                </p>

                <button
                  onClick={() => setActiveTabSub('society')}
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  <Building size={14} /> Enter Society Lounge
                </button>
              </div>

              {/* Active Monthly Challenge */}
              <div style={{
                background: 'linear-gradient(135deg, var(--color-forest) 0%, var(--color-forest-dark) 100%)',
                color: '#FFFFFF',
                borderRadius: 'var(--radius-lg)',
                padding: '24px',
                boxShadow: 'var(--shadow-sm)'
              }}>
                <span className="badge badge-sage" style={{ marginBottom: '10px' }}>
                  <Trophy size={12} color="var(--color-forest)" /> Active Challenge
                </span>
                <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: '#F6F2E9', marginBottom: '6px' }}>
                  30-Day Balcony Green Challenge
                </h4>
                <p style={{ fontSize: '0.8rem', color: '#C8D5CC', lineHeight: '1.4', marginBottom: '16px' }}>
                  Post 1 photo every week of your growing seedlings or monsoon balcony setup. Unlock the exclusive "Urban Jungle" badge + ₹500 store credits.
                </p>

                <button
                  onClick={() => setIsNewPostModalOpen(true)}
                  className="btn btn-terracotta btn-sm"
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  Join Challenge & Post
                </button>
              </div>

            </div>

          </div>
        )}

        {/* =========================================================================
            TAB 1b: INSPIRATION — content type inside Community (per IA)
           ========================================================================= */}
        {activeTabSub === 'inspiration' && (() => {
          const inspoPosts = posts
            .filter(p => p.kind === 'inspiration')
            .filter(p => inspoFilter === 'All' || guessCategory(`${p.caption} ${(p.plantTags || []).join(' ')}`) === inspoFilter);
          const lookbooks = GARDEN_INSPO_LOOKBOOKS
            .filter(item => inspoFilter === 'All' || guessCategory(`${item.dimensions} ${item.style} ${(item.plantsUsed || []).join(' ')}`) === inspoFilter);

          return (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.75rem', color: 'var(--color-forest)', margin: 0 }}>
                  Get Inspired
                </h3>
                <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)', marginTop: 2 }}>
                  Curated garden lookbooks and real setups shared by the NIVA community — one place for every kind of plant inspiration.
                </p>
              </div>
              <button
                onClick={() => { if (!user) return requireLogin('Sharing inspiration'); setNewPostKind('inspiration'); setIsNewPostModalOpen(true); }}
                className="btn btn-primary"
              >
                <Camera size={16} /> Share Inspiration
              </button>
            </div>

            {/* Category filter — shared across curated lookbooks + community inspiration posts */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '26px', flexWrap: 'wrap' }}>
              {INSPO_CATEGORIES.map(cat => (
                <button
                  key={cat}
                  onClick={() => setInspoFilter(cat)}
                  className={`filter-chip ${inspoFilter === cat ? 'active' : ''}`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Curated Garden Lookbooks — "Shop the Look" bundles */}
            {lookbooks.length > 0 && (
              <div style={{ marginBottom: '40px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '16px' }}>
                  <Sparkles size={16} color="var(--color-terracotta)" />
                  <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--color-forest)', margin: 0 }}>Garden Lookbooks</h4>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: '20px' }}>
                  {lookbooks.map(item => {
                    const isSaved = wishlist.includes(item.id);
                    return (
                      <div key={item.id} onClick={() => setSelectedInspoModal(item)} className="card-base" style={{ cursor: 'pointer', overflow: 'hidden', position: 'relative' }}>
                        <div style={{ position: 'relative', height: 200 }}>
                          <img src={api.assetUrl(item.image)} alt={item.title} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                          <button
                            onClick={(e) => { e.stopPropagation(); toggleWishlist(item.id); }}
                            style={{ position: 'absolute', top: 10, right: 10, width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--shadow-sm)' }}
                          >
                            <Bookmark size={14} color={isSaved ? '#E63946' : '#5C5C5C'} fill={isSaved ? '#E63946' : 'none'} />
                          </button>
                        </div>
                        <div style={{ padding: '14px 16px' }}>
                          <div style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)', marginBottom: 4 }}>By {item.creator}</div>
                          <h5 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.05rem', color: 'var(--color-forest)', margin: '0 0 10px' }}>{item.title}</h5>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
                            <span style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--color-forest)' }}>₹{item.discountedBundlePrice}</span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.76rem', fontWeight: 700, color: 'var(--color-forest)' }}>
                              <ShoppingBag size={12} /> Shop This Look
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Community-shared inspiration */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '16px' }}>
              <Camera size={16} color="var(--color-terracotta)" />
              <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--color-forest)', margin: 0 }}>From the Community</h4>
            </div>
            {inspoPosts.length === 0 ? (
              <div className="card-base" style={{ padding: '40px', textAlign: 'center', color: 'var(--color-charcoal-muted)' }}>
                <Sparkles size={30} style={{ color: 'var(--color-forest)', marginBottom: 10 }} />
                <p style={{ margin: '0 0 6px', fontWeight: 700, color: 'var(--color-forest)' }}>No inspiration posts yet</p>
                <p style={{ fontSize: '0.85rem', margin: 0 }}>Be the first to share your setup — it may end up featured here.</p>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))', gap: '20px' }}>
                {inspoPosts.map(post => (
                  <article key={post.id} className="card-base" style={{ overflow: 'hidden', padding: 0 }}>
                    {post.imageUrl && (
                      <img src={api.assetUrl(post.imageUrl)} alt={post.caption} style={{ width: '100%', height: 190, objectFit: 'cover', display: 'block' }} />
                    )}
                    <div style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', marginBottom: 6 }}>
                        @{post.authorHandle} · {new Date(post.createdAt).toLocaleDateString('en-IN')}
                      </div>
                      <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal)', lineHeight: 1.45, margin: 0 }}>{post.caption}</p>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 12 }}>
                        <button onClick={() => handleLikePost(post)} style={{
                          display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', cursor: 'pointer',
                          color: post.isLiked ? '#E63946' : 'var(--color-charcoal-muted)', fontWeight: 700, fontSize: '0.82rem', padding: 0,
                        }}>
                          <Heart size={16} fill={post.isLiked ? '#E63946' : 'none'} color={post.isLiked ? '#E63946' : 'currentColor'} /> {post.likesCount}
                        </button>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--color-charcoal-muted)', fontSize: '0.82rem' }}>
                          <MessageCircle size={15} /> {(post.comments || []).length}
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
          );
        })()}

        {/* =========================================================================
            TAB 2: SOCIETY CLUB HUB (Spec #30)
           ========================================================================= */}
        {activeTabSub === 'society' && (
          <div style={{
            background: 'var(--bg-surface)',
            borderRadius: 'var(--radius-xl)',
            padding: '36px',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-md)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '28px', flexWrap: 'wrap', gap: '14px' }}>
              <div>
                <span className="badge badge-forest">Hyperlocal Society Hub</span>
                <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: 'var(--color-forest)', marginTop: '4px' }}>
                  {currentSociety.name}
                </h2>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)' }}>
                  {[currentSociety.city, currentCity?.state].filter(Boolean).join(' · ')} • Resident plant community
                </p>
              </div>

              <button
                onClick={() => setIsLocationModalOpen(true)}
                className="btn btn-secondary btn-sm"
              >
                Switch Society Location
              </button>
            </div>

            {/* Society Activities Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: '20px' }}>
              
              <div style={{ background: 'var(--bg-surface-subtle)', padding: '20px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                <h4 style={{ fontWeight: '700', fontSize: '1.05rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
                  🌱 This Weekend: Society Seed Swap
                </h4>
                <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal)', lineHeight: '1.4', marginBottom: '12px' }}>
                  Clubhouse Amphitheatre • Saturday 10:00 AM. Bring your spare cuttings, rooted pothos, and heirloom seeds.
                </p>
                <button
                  onClick={() => toggleLocalAction('seedSwap')}
                  className="btn btn-primary btn-sm"
                  aria-pressed={!!localActions.seedSwap}
                >
                  {localActions.seedSwap ? "You're attending ✓" : 'RSVP Attending (38 going)'}
                </button>
              </div>

              <div style={{ background: 'var(--bg-surface-subtle)', padding: '20px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                <h4 style={{ fontWeight: '700', fontSize: '1.05rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
                  🛵 Bulk Society Gardener Dispatch
                </h4>
                <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal)', lineHeight: '1.4', marginBottom: '12px' }}>
                  5 neighboring apartments in Tower 4 & 6 booked Friday morning mali visits. Join the route and save 25% on service charges!
                </p>
                <button
                  onClick={() => toggleLocalAction('groupRoute')}
                  className="btn btn-terracotta btn-sm"
                  aria-pressed={!!localActions.groupRoute}
                >
                  {localActions.groupRoute ? 'Route joined ✓ · 25% off' : 'Join Route (Save 25%)'}
                </button>
              </div>

            </div>
          </div>
        )}

        {/* =========================================================================
            TAB 3: LEND & BORROW — real listings / requests / message threads
            (server state via /api/lend; see LendBorrowExchange.jsx)
           ========================================================================= */}
        {activeTabSub === 'exchange' && (
          <LendBorrowExchange
            currentSociety={currentSociety}
            user={user}
            showToast={showToast}
            onRequireLogin={() => { setAuthModalMode('login'); setIsAuthModalOpen(true); }}
            onOpenLocation={() => setIsLocationModalOpen(true)}
          />
        )}

        {/* =========================================================================
            TAB 4: PLANT Q&A & DOCTOR (Spec #25)
           ========================================================================= */}
        {activeTabSub === 'qa' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
            
            {/* Ask Question Form — posts into the real feed as a question */}
            <form onSubmit={submitQuestion} style={{
              background: 'var(--bg-surface)',
              borderRadius: 'var(--radius-xl)',
              padding: '28px',
              border: '1px solid var(--color-border)',
              boxShadow: 'var(--shadow-sm)'
            }}>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.45rem', color: 'var(--color-forest)', marginBottom: '6px' }}>
                Ask a Plant Doctor or Fellow Growers
              </h3>
              <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', marginBottom: '16px' }}>
                Upload plant symptoms, yellowing leaves, or ask about Delhi summer & monsoon survival.
              </p>

              <div style={{ display: 'flex', gap: '10px' }}>
                <input
                  type="text"
                  value={newQuestion}
                  onChange={(e) => setNewQuestion(e.target.value)}
                  placeholder="e.g. Why are my Areca Palm tips turning brown and crispy?"
                  style={{
                    flex: 1,
                    padding: '12px 16px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-border)',
                    fontSize: '0.88rem',
                    outline: 'none'
                  }}
                />
                <button type="submit" className="btn btn-primary" disabled={questionBusy}>
                  {questionBusy ? 'Posting…' : 'Ask Question'}
                </button>
              </div>
            </form>

            {/* Q&A List — real question posts from the feed */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {posts.filter(p => p.kind === 'question').map(qa => (
                <div
                  key={qa.id}
                  className="card-base"
                  style={{ padding: '28px' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <span className="badge badge-forest">Question</span>
                    <span style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-light)' }}>
                      Asked by {qa.authorName} • {new Date(qa.createdAt).toLocaleDateString('en-IN')}
                    </span>
                  </div>

                  <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)', marginBottom: '16px' }}>
                    "{qa.caption}"
                  </h3>

                  {(qa.comments || []).length > 0 ? (
                    <div style={{
                      background: 'var(--bg-surface-subtle)',
                      borderRadius: 'var(--radius-md)',
                      padding: '18px 20px',
                      borderLeft: '4px solid var(--color-forest)'
                    }}>
                      {(qa.comments || []).slice(-2).map((c, i) => (
                        <p key={i} style={{ fontSize: '0.86rem', color: 'var(--color-charcoal)', lineHeight: '1.55', margin: i ? '8px 0 0' : 0 }}>
                          <strong>{c.user}:</strong> {c.text}
                        </p>
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', margin: 0 }}>
                      No answers yet — share what you know in the comments.
                    </p>
                  )}
                </div>
              ))}
              {posts.filter(p => p.kind === 'question').length === 0 && (
                <p style={{ color: 'var(--color-charcoal-muted)' }}>No questions yet — ask the first one above.</p>
              )}
            </div>

          </div>
        )}

        {/* =========================================================================
            TAB 5: COMMUNITY CHALLENGES (Spec #48)
           ========================================================================= */}
        {activeTabSub === 'challenges' && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
            gap: '24px'
          }}>
            {[
              {
                title: '30-Day Balcony Makeover',
                reward: '🪴 "Urban Jungle" Badge + ₹500 Coupon',
                desc: 'Grow any 3 plants for 30 days and post weekly progression photo.',
                participants: '412 active',
                deadline: 'Ending in 12 days',
              },
              {
                title: 'Seed to Table Harvest Challenge',
                reward: '🌾 "First Harvest" Badge + Free Seed Box',
                desc: 'Sow Italian Basil or Cherry Tomato seeds and share your first culinary harvest photo.',
                participants: '260 active',
                deadline: 'Ongoing year-round',
              },
              {
                title: 'Delhi Monsoon Survival Guild',
                reward: '🌧️ "Monsoon Master" Badge',
                desc: 'Prevent root-rot during heavy rains using lightweight perlite potting mix.',
                participants: '189 active',
                deadline: 'July–September',
              }
            ].map((chal, idx) => (
              <div
                key={idx}
                className="card-base"
                style={{ padding: '28px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
              >
                <div>
                  <span className="badge badge-terracotta" style={{ marginBottom: '10px' }}>Active Community Quest</span>
                  <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: 'var(--color-forest)', marginTop: '4px', marginBottom: '8px' }}>
                    {chal.title}
                  </h3>
                  <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', lineHeight: '1.4', marginBottom: '14px' }}>
                    {chal.desc}
                  </p>
                  <div style={{ background: 'var(--color-forest-pale)', padding: '10px 12px', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem', color: 'var(--color-forest)', fontWeight: '700', marginBottom: '16px' }}>
                    🏆 Reward: {chal.reward}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '14px', borderTop: '1px solid var(--color-border)' }}>
                  <span style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-light)' }}>{chal.participants}</span>
                  <button
                    onClick={() => setIsNewPostModalOpen(true)}
                    className="btn btn-primary btn-sm"
                  >
                    Post Progress
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

      </div>

      {/* New Post Modal */}
      {isNewPostModalOpen && (
        <div className="modal-overlay" onClick={() => setIsNewPostModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px' }}>
            <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)' }}>
                Share Your Balcony with Neighbors
              </h3>
              <button onClick={() => setIsNewPostModalOpen(false)} style={{ padding: 0 }}>
                ✕
              </button>
            </div>

            <form onSubmit={handleCreatePost} style={{ padding: '24px' }}>
              <label className="form-label">Post type</label>
              <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                {[['story', '📸 Plant Story'], ['inspiration', '✨ Inspiration'], ['tip', '💡 Care Tip'], ['question', '❓ Question']].map(([k, label]) => (
                  <button key={k} type="button" onClick={() => setNewPostKind(k)}
                    className={`filter-chip ${newPostKind === k ? 'active' : ''}`} style={{ fontSize: '0.8rem' }}>
                    {label}
                  </button>
                ))}
              </div>

              <div style={{ height: '180px', borderRadius: 'var(--radius-md)', overflow: 'hidden', marginBottom: '16px', background: '#222' }}>
                <img
                  src="https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=800&q=80"
                  alt="Preview"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>

              <label className="form-label">Write your caption</label>
              <textarea
                rows="3"
                value={newPostCaption}
                onChange={(e) => setNewPostCaption(e.target.value)}
                placeholder="Tell the community about your plants, morning light routine, or balcony transformation..."
                style={{ width: '100%', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', fontSize: '0.88rem', outline: 'none', marginBottom: '16px' }}
              />

              <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={postingBusy}>
                {postingBusy ? 'Publishing…' : 'Publish to Community Feed 🌿'}
              </button>
            </form>
          </div>
        </div>
      )}

      <style>{`
        @media (max-width: 860px) {
          .feed-layout-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
