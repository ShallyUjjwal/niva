import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { SUBSCRIPTIONS_DATA } from '../../data/mockData';
import { 
  Droplets, 
  Sparkles, 
  Heart, 
  Calendar, 
  Plus, 
  Check, 
  Award, 
  ShieldCheck, 
  Clock, 
  Camera, 
  User, 
  ArrowRight,
  TrendingUp,
  AlertCircle,
  X,
  Upload
} from 'lucide-react';

export default function MyGardenDashboard() {
  const { 
    myGardenPlants, 
    waterPlant, 
    fertilizePlant, 
    userBadges, 
    userSubscription, 
    setUserSubscription, 
    setActiveTab,
    addCustomPlantToGarden,
    showToast 
  } = useGarden();

  const [activeTabSub, setActiveTabSub] = useState('plants'); // 'plants' | 'journal' | 'badges' | 'subscription'
  const [selectedPlantForJournal, setSelectedPlantForJournal] = useState(myGardenPlants[0]);
  const [isAddPlantOpen, setIsAddPlantOpen] = useState(false);

  // Quick stats
  const totalPlants = myGardenPlants.length;
  const plantsNeedingWater = myGardenPlants.filter(p => p.lastWateredDaysAgo >= p.waterEveryDays - 1);
  const avgHealth = Math.round(myGardenPlants.reduce((sum, p) => sum + (p.healthScore || 90), 0) / (totalPlants || 1));

  const handleWaterAll = () => {
    myGardenPlants.forEach(p => waterPlant(p.id));
    showToast('All Plants Hydrated! 💦', 'All plants received fresh water.');
  };

  const handleSubscribe = (subPlan) => {
    setUserSubscription(subPlan.name);
    showToast('Subscription Updated! 🌿', `You are now on the ${subPlan.name} care plan.`);
  };

  return (
    <div style={{ padding: '24px 0 60px 0' }}>
      <div className="container">
        
        {/* User Profile Header (Spec #20) */}
        <div style={{
          background: 'var(--bg-surface)',
          borderRadius: 'var(--radius-xl)',
          padding: '32px 36px',
          border: '1px solid var(--color-border)',
          boxShadow: 'var(--shadow-md)',
          marginBottom: '32px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '24px'
        }} className="garden-profile-header">
          
          <div className="garden-identity" style={{ display: 'flex', alignItems: 'center', gap: '20px', minWidth: 0 }}>
            <div className="garden-avatar" style={{
              width: '84px',
              height: '84px',
              flexShrink: 0,
              borderRadius: '50%',
              overflow: 'hidden',
              border: '3px solid var(--color-forest)',
              boxShadow: '0 4px 14px rgba(24, 58, 42, 0.2)'
            }}>
              <img
                src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80"
                alt="Shally Sharma"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 'clamp(1.3rem, 5.5vw, 1.8rem)', color: 'var(--color-forest)', overflowWrap: 'anywhere' }}>
                  Shally's Balcony Garden
                </h1>
                <span className="badge badge-forest">@shallysgarden</span>
              </div>

              <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
                ATS Village, Sector 93A, Noida • East-facing 8×5 Balcony
              </p>

              {/* Status pills */}
              <div style={{ display: 'flex', gap: '8px', rowGap: '6px', marginTop: '10px', flexWrap: 'wrap' }}>
                <span className="badge badge-sage">🌿 {totalPlants} Active Plants</span>
                <span className="badge badge-gold">⭐ Avg Health: {avgHealth}%</span>
                <span className="badge badge-forest">🛡️ {userSubscription} Member</span>
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="garden-quick-actions" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              onClick={handleWaterAll}
              className="btn btn-sage btn-sm"
              style={{ fontWeight: '700' }}
            >
              <Droplets size={15} color="var(--color-forest)" /> Water All Plants
            </button>

            <button
              onClick={() => setIsAddPlantOpen(true)}
              className="btn btn-outline btn-sm"
              style={{ borderColor: 'var(--color-forest)', color: 'var(--color-forest)' }}
            >
              <Plus size={15} /> Add Your Plant
            </button>
            <button
              onClick={() => setActiveTab('shop')}
              className="btn btn-primary btn-sm"
            >
              <Plus size={15} /> Adopt New Plant
            </button>
          </div>

        </div>

        {/* Navigation Tabs */}
        <div className="garden-tabs" style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--color-border)', paddingBottom: '12px', marginBottom: '28px', overflowX: 'auto' }}>
          <button
            onClick={() => setActiveTabSub('plants')}
            className={`filter-chip ${activeTabSub === 'plants' ? 'active' : ''}`}
          >
            🌱 My Plants ({totalPlants})
          </button>

          <button
            onClick={() => setActiveTabSub('journal')}
            className={`filter-chip ${activeTabSub === 'journal' ? 'active' : ''}`}
          >
            📖 Growth Journal & Timelines
          </button>

          <button
            onClick={() => setActiveTabSub('badges')}
            className={`filter-chip ${activeTabSub === 'badges' ? 'active' : ''}`}
          >
            🏆 Achievements & Badges ({userBadges.filter(b => b.unlocked).length}/{userBadges.length})
          </button>

          <button
            onClick={() => setActiveTabSub('subscription')}
            className={`filter-chip ${activeTabSub === 'subscription' ? 'active' : ''}`}
          >
            🛡️ Care Subscription ({userSubscription})
          </button>
        </div>

        {/* =========================================================================
            TAB 1: MY DIGITAL PLANTS & WATERING TIMERS (Spec #21 & #36)
           ========================================================================= */}
        {activeTabSub === 'plants' && (
          <div>
            {/* Health Alert banner if any need water */}
            {plantsNeedingWater.length > 0 && (
              <div style={{
                background: 'var(--color-terracotta-pale)',
                border: '1px solid rgba(155, 94, 60, 0.3)',
                borderRadius: 'var(--radius-md)',
                padding: '14px 20px',
                marginBottom: '24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <AlertCircle size={20} color="var(--color-terracotta)" />
                  <div>
                    <span style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--color-terracotta)' }}>
                      {plantsNeedingWater.length} plant{plantsNeedingWater.length > 1 ? 's' : ''} need watering today!
                    </span>
                    <span style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', display: 'block' }}>
                      {plantsNeedingWater.map(p => p.name).join(', ')}
                    </span>
                  </div>
                </div>

                <button
                  onClick={handleWaterAll}
                  className="btn btn-terracotta btn-sm"
                >
                  <Droplets size={14} /> Water Now
                </button>
              </div>
            )}

            {/* Plants Grid */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(310px, 100%), 1fr))',
              gap: '24px'
            }}>
              {myGardenPlants.map(plant => {
                const daysRemaining = Math.max(0, plant.waterEveryDays - plant.lastWateredDaysAgo);
                const isThirsty = daysRemaining <= 1;

                return (
                  <div
                    key={plant.id}
                    className="card-base"
                    style={{
                      padding: '20px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      borderLeft: `4px solid ${isThirsty ? 'var(--color-terracotta)' : 'var(--color-forest)'}`
                    }}
                  >
                    <div>
                      {/* Top Row: Photo + Nickname */}
                      <div style={{ display: 'flex', gap: '14px', alignItems: 'center', marginBottom: '16px' }}>
                        <img
                          src={plant.image}
                          alt={plant.name}
                          style={{ width: '68px', height: '68px', borderRadius: 'var(--radius-md)', objectFit: 'cover' }}
                        />
                        <div>
                          <span className="badge badge-forest" style={{ fontSize: '0.68rem', marginBottom: '4px' }}>
                            {plant.location}
                          </span>
                          <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-forest)', lineHeight: '1.2' }}>
                            "{plant.nickname}"
                          </h3>
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)' }}>
                            {plant.name}
                          </div>
                        </div>
                      </div>

                      {/* Health Meter */}
                      <div style={{ marginBottom: '16px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '4px' }}>
                          <span style={{ color: 'var(--color-charcoal-muted)' }}>Plant Vitality</span>
                          <span style={{ fontWeight: '700', color: 'var(--color-forest)' }}>{plant.healthScore || 92}% ({plant.healthStatus})</span>
                        </div>
                        <div style={{ height: '6px', background: 'rgba(24, 58, 42, 0.1)', borderRadius: 'var(--radius-full)', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${plant.healthScore || 92}%`, background: 'var(--color-forest)', borderRadius: 'var(--radius-full)' }} />
                        </div>
                      </div>

                      {/* Care Countdown Status */}
                      <div style={{
                        background: isThirsty ? 'var(--color-terracotta-pale)' : 'var(--bg-surface-subtle)',
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-sm)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        fontSize: '0.78rem',
                        marginBottom: '16px'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ color: 'var(--color-charcoal-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Droplets size={13} color="var(--color-forest)" /> Water Schedule:
                          </span>
                          <span style={{ fontWeight: '700', color: isThirsty ? 'var(--color-terracotta)' : 'var(--color-forest)' }}>
                            {isThirsty ? '⚠️ Needs water today!' : `Next in ${daysRemaining} days`}
                          </span>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ color: 'var(--color-charcoal-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Sparkles size={13} color="var(--color-gold)" /> Fertilizer:
                          </span>
                          <span style={{ fontWeight: '600', color: 'var(--color-charcoal)' }}>
                            Given {plant.lastFertilizedDaysAgo} days ago
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', paddingTop: '12px', borderTop: '1px solid var(--color-border)' }}>
                      <button
                        onClick={() => waterPlant(plant.id)}
                        className={`btn btn-sm ${isThirsty ? 'btn-terracotta' : 'btn-secondary'}`}
                        style={{ fontSize: '0.78rem' }}
                      >
                        <Droplets size={14} /> Watered
                      </button>

                      <button
                        onClick={() => fertilizePlant(plant.id)}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '0.78rem' }}
                      >
                        <Sparkles size={14} /> Nutrients
                      </button>
                    </div>

                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* =========================================================================
            TAB 2: GROWTH JOURNAL TIMELINE (Spec #22)
           ========================================================================= */}
        {activeTabSub === 'journal' && selectedPlantForJournal && (
          <div style={{
            background: 'var(--bg-surface)',
            borderRadius: 'var(--radius-xl)',
            padding: '36px',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-md)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '14px' }}>
              <div>
                <span className="badge badge-forest">Visual Timeline</span>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.75rem', color: 'var(--color-forest)', marginTop: '4px' }}>
                  Growth Journey of "{selectedPlantForJournal.nickname}"
                </h3>
                <p style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-muted)' }}>
                  Documenting leaf fenestrations, repotting, and seasonal milestones.
                </p>
              </div>

              {/* Plant selector switcher */}
              <div style={{ display: 'flex', gap: '8px' }}>
                {myGardenPlants.map(p => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedPlantForJournal(p)}
                    className={`filter-chip ${selectedPlantForJournal.id === p.id ? 'active' : ''}`}
                    style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                  >
                    {p.nickname}
                  </button>
                ))}
              </div>
            </div>

            {/* Visual Timeline Progression */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
              gap: '24px',
              position: 'relative'
            }}>
              {(selectedPlantForJournal.journal || []).map((entry, idx) => (
                <div
                  key={idx}
                  style={{
                    background: 'var(--bg-surface-subtle)',
                    borderRadius: 'var(--radius-lg)',
                    padding: '18px',
                    border: '1px solid var(--color-border)',
                    position: 'relative'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <span className="badge badge-terracotta" style={{ fontWeight: '800' }}>
                      {entry.day}
                    </span>
                    <span style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-light)' }}>
                      {entry.date}
                    </span>
                  </div>

                  <div style={{ height: '220px', borderRadius: 'var(--radius-md)', overflow: 'hidden', marginBottom: '12px' }}>
                    <img
                      src={entry.image}
                      alt={entry.day}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>

                  <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal)', lineHeight: '1.45' }}>
                    {entry.note}
                  </p>
                </div>
              ))}
            </div>

            {/* Add New Milestone Entry */}
            <div style={{ marginTop: '32px', textAlign: 'center', paddingTop: '24px', borderTop: '1px solid var(--color-border)' }}>
              <button
                onClick={() => showToast('Photo Added 📸', 'New growth milestone recorded for Monty!')}
                className="btn btn-secondary"
              >
                <Camera size={16} /> Add Day {(selectedPlantForJournal.journal?.length || 1) * 30 + 30} Progress Photo
              </button>
            </div>
          </div>
        )}

        {/* =========================================================================
            TAB 3: ACHIEVEMENTS & GAMIFICATION (Spec #47)
           ========================================================================= */}
        {activeTabSub === 'badges' && (
          <div style={{
            background: 'var(--bg-surface)',
            borderRadius: 'var(--radius-xl)',
            padding: '36px',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-md)'
          }}>
            <div style={{ marginBottom: '28px' }}>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.75rem', color: 'var(--color-forest)' }}>
                Plant Parent Achievements
              </h3>
              <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)' }}>
                Celebrate mindful milestones in your urban growing journey.
              </p>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))',
              gap: '20px'
            }}>
              {userBadges.map(badge => (
                <div
                  key={badge.id}
                  style={{
                    padding: '20px',
                    borderRadius: 'var(--radius-lg)',
                    background: badge.unlocked ? 'var(--color-forest-pale)' : '#F5F5F5',
                    border: `1px solid ${badge.unlocked ? 'var(--color-forest)' : 'var(--color-border)'}`,
                    display: 'flex',
                    gap: '16px',
                    alignItems: 'center',
                    opacity: badge.unlocked ? 1 : 0.6
                  }}
                >
                  <div style={{
                    width: '56px',
                    height: '56px',
                    borderRadius: '50%',
                    background: badge.unlocked ? 'var(--color-forest)' : '#E0E0E0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.8rem',
                    flexShrink: 0,
                    boxShadow: badge.unlocked ? '0 4px 12px rgba(24, 58, 42, 0.25)' : 'none'
                  }}>
                    {badge.icon}
                  </div>

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <h4 style={{ fontWeight: '700', fontSize: '1rem', color: 'var(--color-forest)' }}>
                        {badge.name}
                      </h4>
                      {badge.unlocked && <Check size={14} color="var(--color-forest)" />}
                    </div>

                    <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '2px', lineHeight: '1.3' }}>
                      {badge.desc}
                    </p>

                    <span style={{ fontSize: '0.72rem', fontWeight: '700', color: badge.unlocked ? 'var(--color-terracotta)' : 'var(--color-charcoal-light)', display: 'block', marginTop: '6px' }}>
                      {badge.unlocked ? `Unlocked: ${badge.date}` : `Progress: ${badge.progress}`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* =========================================================================
            TAB 4: SUBSCRIPTION CARE PLANS (Spec #37)
           ========================================================================= */}
        {activeTabSub === 'subscription' && (
          <div>
            <div style={{ textAlign: 'center', maxWidth: '600px', margin: '0 auto 36px auto' }}>
              <span className="badge badge-forest">Zero-Effort Greenery</span>
              <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.2rem', color: 'var(--color-forest)', marginTop: '6px' }}>
                Keep Your Garden Happy
              </h2>
              <p style={{ fontSize: '0.9rem', color: 'var(--color-charcoal-muted)', marginTop: '4px' }}>
                Monthly expert gardener visits, seasonal pruning, organic fertilizers, and free plant replacement guarantee.
              </p>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
              gap: '24px'
            }}>
              {SUBSCRIPTIONS_DATA.map(sub => {
                const isActive = userSubscription === sub.name;
                return (
                  <div
                    key={sub.id}
                    className="card-base"
                    style={{
                      padding: '32px 28px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      border: sub.popular ? '2px solid var(--color-forest)' : '1px solid var(--color-border)',
                      position: 'relative'
                    }}
                  >
                    {sub.popular && (
                      <div style={{
                        position: 'absolute',
                        top: '-12px',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        background: 'var(--color-terracotta)',
                        color: '#FFF',
                        padding: '3px 14px',
                        borderRadius: 'var(--radius-full)',
                        fontSize: '0.72rem',
                        fontWeight: '800',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em'
                      }}>
                        Most Popular in Noida
                      </div>
                    )}

                    <div>
                      <span className="badge badge-forest">{sub.badge}</span>
                      <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)', marginTop: '10px' }}>
                        {sub.name}
                      </h3>

                      <div style={{ margin: '18px 0', display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                        <span style={{ fontSize: '2.2rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                          ₹{sub.pricePerMonth}
                        </span>
                        <span style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-light)' }}>
                          / month
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '28px' }}>
                        {sub.features.map((feat, idx) => (
                          <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.84rem', color: 'var(--color-charcoal)' }}>
                            <Check size={16} color="var(--color-forest)" style={{ flexShrink: 0, marginTop: '2px' }} />
                            <span>{feat}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      onClick={() => handleSubscribe(sub)}
                      className={`btn ${isActive ? 'btn-sage' : sub.popular ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ width: '100%', justifyContent: 'center' }}
                    >
                      {isActive ? 'Current Active Plan ✓' : 'Subscribe to Plan'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      </div>

      <style>{`
        @media (max-width: 768px) {
          .garden-profile-header {
            flex-direction: column !important;
            align-items: stretch !important;
            padding: 20px 18px !important;
            gap: 16px !important;
            margin-bottom: 22px !important;
          }
          .garden-identity {
            gap: 14px !important;
          }
          .garden-avatar {
            width: 64px !important;
            height: 64px !important;
            border-width: 2px !important;
          }
          .garden-quick-actions .btn {
            flex: 1 1 auto !important;
            justify-content: center !important;
          }
          .garden-tabs {
            padding-bottom: 8px !important;
            margin-bottom: 20px !important;
            scrollbar-width: none !important;
          }
          .garden-tabs::-webkit-scrollbar {
            display: none !important;
          }
        }
      `}</style>

      {isAddPlantOpen && (
        <AddYourPlantModal
          onClose={() => setIsAddPlantOpen(false)}
          onSave={(details) => {
            addCustomPlantToGarden(details);
            setIsAddPlantOpen(false);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Add Your Plant — for plants people already own (not shop adoptions).
// Name is the only required field; everything else has a sensible default.
// ---------------------------------------------------------------------------
function AddYourPlantModal({ onClose, onSave }) {
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [location, setLocation] = useState('');
  const [waterEveryDays, setWaterEveryDays] = useState(7);
  const [image, setImage] = useState('');
  const [error, setError] = useState(null);

  const LOCATIONS = ['Balcony', 'Living Room', 'Bedroom', 'Kitchen', 'Bathroom', 'Study / Desk', 'Garden / Terrace', 'Office'];

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image is too large — please pick one under 5 MB.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result));
    reader.readAsDataURL(file);
  };

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Give your plant a name so NIVA can track it.');
      return;
    }
    onSave({ name, nickname, location, image, waterEveryDays: Number(waterEveryDays) || 7 });
  };

  const inputStyle = {
    width: '100%', padding: '10px 12px', borderRadius: 'var(--radius-sm, 8px)',
    border: '1px solid var(--color-border)', fontSize: '0.9rem',
    background: '#fbfcfa', boxSizing: 'border-box', outline: 'none',
  };
  const labelStyle = {
    display: 'block', fontSize: '0.75rem', fontWeight: 700,
    color: 'var(--color-forest)', margin: '14px 0 5px', letterSpacing: '0.02em',
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(15,25,18,0.45)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="add-plant-sheet"
        style={{
          background: '#fff', borderRadius: 'var(--radius-lg, 16px)', maxWidth: 460, width: '100%',
          maxHeight: '88vh', overflowY: 'auto', padding: '22px 24px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', color: 'var(--color-forest)', fontSize: '1.25rem' }}>
              Add Your Plant 🌱
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: '0.8rem', color: 'var(--color-charcoal-muted)' }}>
              Already have a plant at home? Track it here.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{ background: 'var(--color-sage-pale, #eef2ee)', border: 'none', borderRadius: '50%', width: 32, height: 32, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-forest)' }}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={submit}>
          <label style={labelStyle}>Plant name *</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Monstera Deliciosa"
            style={inputStyle}
            autoFocus
          />

          <label style={labelStyle}>Nickname</label>
          <input
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="e.g. Monty (optional)"
            style={inputStyle}
          />

          <label style={labelStyle}>Where does it live?</label>
          <select value={location} onChange={(e) => setLocation(e.target.value)} style={inputStyle}>
            <option value="">Choose a spot…</option>
            {LOCATIONS.map((loc) => <option key={loc} value={loc}>{loc}</option>)}
          </select>

          <label style={labelStyle}>Watering frequency</label>
          <select value={waterEveryDays} onChange={(e) => setWaterEveryDays(Number(e.target.value))} style={inputStyle}>
            <option value={2}>Every 2 days — thirsty plant</option>
            <option value={4}>Every 4 days</option>
            <option value={7}>Once a week</option>
            <option value={10}>Every 10 days</option>
            <option value={14}>Every 2 weeks</option>
            <option value={21}>Every 3 weeks — low maintenance</option>
          </select>

          <label style={labelStyle}>Photo</label>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            {image ? (
              <img
                src={image}
                alt="Plant preview"
                style={{ width: 52, height: 52, borderRadius: 'var(--radius-sm, 8px)', objectFit: 'cover' }}
              />
            ) : (
              <div style={{ width: 52, height: 52, borderRadius: 'var(--radius-sm, 8px)', background: 'var(--color-sage-pale, #eef2ee)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-forest)' }}>
                <Camera size={20} />
              </div>
            )}
            <label
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer',
                padding: '7px 14px', borderRadius: 'var(--radius-sm, 8px)',
                border: '1px solid var(--color-border)', fontSize: '0.8rem', fontWeight: 700,
                color: 'var(--color-forest)', background: '#fff',
              }}
            >
              <Upload size={13} /> {image ? 'Change photo' : 'Upload photo'}
              <input type="file" accept="image/*" onChange={handleFile} hidden />
            </label>
            {image && (
              <button
                type="button"
                onClick={() => setImage('')}
                style={{ background: 'transparent', border: 'none', color: 'var(--color-terracotta)', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline' }}
              >
                Remove
              </button>
            )}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)', marginTop: 4 }}>
            Optional — a leafy photo makes your garden wall feel real. Stored on this device.
          </div>

          {error && (
            <div
              role="alert"
              style={{
                marginTop: 12, fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-terracotta)',
                background: 'var(--color-terracotta-pale, #fdf1ea)', borderRadius: 8, padding: '9px 12px',
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            style={{
              marginTop: 18, width: '100%', padding: 12, borderRadius: 'var(--radius-sm, 10px)',
              border: 'none', background: 'var(--color-forest)', color: '#fff',
              fontSize: '0.95rem', fontWeight: 800, cursor: 'pointer',
            }}
          >
            Add to My Garden
          </button>
        </form>
      </div>
    </div>
  );
}
