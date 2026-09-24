// Vendor portal: manage the store's installation staff (vendor_installers).

/* ---------------- Installers — store's installation staff ---------------- */
export function InstallersSection({ vendorSlug, showToast }) {
  return <InstallersSectionInner vendorSlug={vendorSlug} showToast={showToast} />;
}

import React from 'react';
import {
  getMyInstallers, addInstaller, updateInstaller, deleteInstaller,
} from '../../lib/vendorsApi';

function InstallersSectionInner({ vendorSlug, showToast }) {
  const [installers, setInstallers] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState(null);
  const [form, setForm] = React.useState({ name: '', phone: '', specialities: '', experienceYears: '', languages: '' });
  const [busy, setBusy] = React.useState(false);
  const [confirmId, setConfirmId] = React.useState(null);

  const load = React.useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getMyInstallers()
      .then(list => { if (!cancelled) setInstallers(list || []); })
      .catch(err => { if (!cancelled) setError(err.message || 'Could not load installers.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  React.useEffect(() => { load(); }, [load]);

  const openAdd = () => {
    setEditing(null);
    setForm({ name: '', phone: '', specialities: '', experienceYears: '', languages: '' });
    setFormOpen(true);
  };

  const openEdit = (inst) => {
    setEditing(inst);
    setForm({
      name: inst.name || '',
      phone: inst.phone || '',
      specialities: (inst.specialities || []).join(', '),
      experienceYears: inst.experienceYears ?? '',
      languages: (inst.languages || []).join(', '),
    });
    setFormOpen(true);
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        specialities: form.specialities.split(',').map(s => s.trim()).filter(Boolean),
        experienceYears: form.experienceYears === '' ? 0 : Number(form.experienceYears),
        languages: form.languages.split(',').map(s => s.trim()).filter(Boolean),
      };
      if (editing) {
        await updateInstaller(editing.id, payload);
        showToast('Installer updated', `${payload.name} has been saved.`);
      } else {
        await addInstaller(payload);
        showToast('Installer added', `${payload.name} is now part of your team.`);
      }
      setFormOpen(false);
      load();
    } catch (err) {
      showToast('Could not save installer', err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  // Two-step inline confirm (instead of window.confirm, which blocks the
  // whole tab and is unusable on mobile webviews).
  const remove = async (inst) => {
    if (confirmId !== inst.id) {
      setConfirmId(inst.id);
      return;
    }
    setConfirmId(null);
    try {
      await deleteInstaller(inst.id);
      showToast('Installer removed', `${inst.name} was removed.`);
      load();
    } catch (err) {
      showToast('Could not remove', err.message, 'error');
    }
  };

  const toggleActive = async (inst) => {
    try {
      await updateInstaller(inst.id, { isActive: !inst.isActive });
      load();
    } catch (err) {
      showToast('Could not update', err.message, 'error');
    }
  };

  const inputStyle = { width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', fontSize: '0.88rem', background: '#fff', boxSizing: 'border-box' };
  const labelStyle = { display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-charcoal)', marginBottom: 4 };

  if (loading) {
    return <div style={{ padding: '30px 0', textAlign: 'center', color: 'var(--color-charcoal-muted)' }}>Loading installers…</div>;
  }
  if (error) {
    return (
      <div style={{ padding: '30px 0', textAlign: 'center' }}>
        <p style={{ color: 'var(--color-charcoal-muted)', marginBottom: 12 }}>{error}</p>
        <button className="btn btn-secondary btn-sm" onClick={load}>Retry</button>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <p style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-muted)', margin: 0 }}>
          Installation staff shown on your storefront. Customers can call them
          for balcony setups, repotting and makeovers.
        </p>
        {!formOpen && (
          <button className="btn btn-primary btn-sm" onClick={openAdd}>+ Add Installer</button>
        )}
      </div>

      {formOpen && (
        <form onSubmit={save} className="card-base" style={{ padding: 18, marginBottom: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>Name *</label>
              <input style={inputStyle} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Ravi Kashyap" required />
            </div>
            <div>
              <label style={labelStyle}>Phone</label>
              <input style={inputStyle} value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="+91…" />
            </div>
            <div>
              <label style={labelStyle}>Specialities (comma separated)</label>
              <input style={inputStyle} value={form.specialities} onChange={e => setForm(f => ({ ...f, specialities: e.target.value }))} placeholder="Balcony setup, Repotting" />
            </div>
            <div>
              <label style={labelStyle}>Experience (years)</label>
              <input style={inputStyle} type="number" min="0" value={form.experienceYears} onChange={e => setForm(f => ({ ...f, experienceYears: e.target.value }))} placeholder="5" />
            </div>
            <div>
              <label style={labelStyle}>Languages (comma separated)</label>
              <input style={inputStyle} value={form.languages} onChange={e => setForm(f => ({ ...f, languages: e.target.value }))} placeholder="Hindi, English" />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : editing ? 'Save Changes' : 'Add Installer'}
            </button>
          </div>
        </form>
      )}

      {installers.length === 0 && !formOpen && (
        <div style={{ padding: '30px 0', textAlign: 'center', color: 'var(--color-charcoal-muted)' }}>
          No installers yet. Click <strong>Add Installer</strong> to list your first team member.
        </div>
      )}

      {installers.length > 0 && (
        <div className="card-base" style={{ padding: 0, overflow: 'hidden' }}>
          {installers.map((inst, idx) => (
            <div key={inst.id} style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: '13px 18px',
              borderBottom: idx === installers.length - 1 ? 'none' : '1px solid var(--color-border)',
              opacity: inst.isActive ? 1 : 0.55,
            }}>
              <div style={{
                width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
                background: 'var(--color-forest-pale, #e7efe7)', color: 'var(--color-forest)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '0.85rem',
              }}>
                {inst.name.split(' ').map(w => w[0]).slice(0, 2).join('')}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--color-charcoal)' }}>
                  {inst.name}{!inst.isActive && <span className="badge badge-terracotta" style={{ marginLeft: 8, fontSize: '0.64rem' }}>Inactive</span>}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {inst.experienceYears}+ yrs{inst.specialities?.length ? ` · ${inst.specialities.join(', ')}` : ''}{inst.phone ? ` · ${inst.phone}` : ''}
                </div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => toggleActive(inst)} title={inst.isActive ? 'Hide from storefront' : 'Show on storefront'}>
                {inst.isActive ? 'Hide' : 'Show'}
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => openEdit(inst)}>Edit</button>
              <button
                className={`btn btn-sm ${confirmId === inst.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => remove(inst)}
                title="Remove"
              >
                {confirmId === inst.id ? 'Confirm?' : 'Remove'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
