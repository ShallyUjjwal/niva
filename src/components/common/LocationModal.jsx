import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { CITIES_MOCK, SOCIETIES_MOCK, SATELLITE_HUBS_MOCK } from '../../data/categories';
import { 
  MapPin, 
  X, 
  Building, 
  Check, 
  Search, 
  Sparkles, 
  Navigation, 
  Radio, 
  Globe, 
  Compass,
  Satellite
} from 'lucide-react';

export default function LocationModal() {
  const {
    isLocationModalOpen,
    setIsLocationModalOpen,
    currentCity,
    setCurrentCity,
    currentSociety,
    setCurrentSociety,
    showToast
  } = useGarden();

  const [pincodeInput, setPincodeInput] = useState('');
  const [selectedCityId, setSelectedCityId] = useState(currentCity.id);
  const [isDetectingSatellite, setIsDetectingSatellite] = useState(false);
  const [satelliteLocked, setSatelliteLocked] = useState(false);
  const [activeLocationTab, setActiveLocationTab] = useState('societies'); // 'societies' | 'satellite' | 'cities'

  if (!isLocationModalOpen) return null;

  const handleSelectCity = (city) => {
    setSelectedCityId(city.id);
    setCurrentCity(city);
    const matched = SOCIETIES_MOCK.find(s => s.city.toLowerCase().includes(city.id)) || SOCIETIES_MOCK[0];
    setCurrentSociety(matched);
  };

  const handleSelectSociety = (society) => {
    setCurrentSociety(society);
    setIsLocationModalOpen(false);
    showToast('Location Updated 📍', `Now browsing as resident of ${society.name}`);
  };

  const handleSelectSatelliteHub = (hub) => {
    setCurrentCity({ id: hub.id, name: hub.name, state: 'Satellite Region', coords: `${hub.lat}° N, ${hub.lng}° E` });
    const matchedSoc = SOCIETIES_MOCK.find(s => s.coords?.includes(hub.lat.toString().slice(0, 4))) || {
      id: `sat-${hub.id}`,
      name: `${hub.name} Central Society`,
      city: hub.name,
      members: 380,
      posts: 1400,
      coords: `${hub.lat}° N, ${hub.lng}° E`,
      satelliteNode: hub.name
    };
    setCurrentSociety(matchedSoc);
    setIsLocationModalOpen(false);
    showToast('🛰️ Satellite Hub Set', `Connected to ${hub.name} (${hub.satellites})`);
  };

  const handlePincodeSubmit = (e) => {
    e.preventDefault();
    if (pincodeInput.length >= 6) {
      setCurrentCity({ id: 'custom', name: `Pincode ${pincodeInput}`, state: 'India', coords: '28.5355° N, 77.3910° E' });
      setCurrentSociety({ id: 'custom-soc', name: `Sector / Area (${pincodeInput})`, city: 'Your Area', members: 120, posts: 450 });
      setIsLocationModalOpen(false);
      showToast('Pincode Set', `Delivering to ${pincodeInput}`);
    }
  };

  // Satellite Geolocation Detection Simulation
  const handleDetectSatelliteLocation = () => {
    setIsDetectingSatellite(true);
    setSatelliteLocked(false);

    setTimeout(() => {
      setIsDetectingSatellite(false);
      setSatelliteLocked(true);
      
      const detectedSoc = SOCIETIES_MOCK[0]; // ATS Village, Noida
      setCurrentSociety(detectedSoc);
      setCurrentCity(CITIES_MOCK[0]);

      showToast('🛰️ Satellite Lock Acquired!', 'GPS: 28.5355° N, 77.3910° E (ATS Village, Sector 93A Noida)');
      setTimeout(() => {
        setIsLocationModalOpen(false);
      }, 1000);
    }, 1800);
  };

  return (
    <div className="modal-overlay" onClick={() => setIsLocationModalOpen(false)}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '580px' }}>
        
        {/* Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--bg-surface)'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.45rem', color: 'var(--color-forest)' }}>
                Location & Satellite Node
              </h3>
              <span className="badge badge-forest" style={{ fontSize: '0.68rem' }}>
                🛰️ Live GPS
              </span>
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
              Select your residential society or detect exact coordinates via satellite GPS.
            </p>
          </div>
          <button onClick={() => setIsLocationModalOpen(false)} style={{ padding: '6px' }}>
            <X size={20} color="var(--color-charcoal-light)" />
          </button>
        </div>

        <div style={{ padding: '24px' }}>

          {/* 🛰️ SATELLITE GPS AUTO-DETECTION BAR */}
          <div style={{
            background: 'linear-gradient(135deg, var(--color-forest) 0%, var(--color-forest-dark) 100%)',
            color: '#FFFFFF',
            borderRadius: 'var(--radius-md)',
            padding: '16px 18px',
            marginBottom: '20px',
            boxShadow: 'var(--shadow-sm)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                background: 'rgba(255, 255, 255, 0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Radio size={20} color="#D4A373" className={isDetectingSatellite ? 'animate-spin' : ''} />
              </div>
              <div>
                <div style={{ fontWeight: '700', fontSize: '0.9rem', color: '#F6F2E9' }}>
                  {isDetectingSatellite ? '🛰️ Locking to NavIC / GPS Satellites...' : satelliteLocked ? '✓ Satellite Position Locked' : 'Detect Live Satellite Location'}
                </div>
                <div style={{ fontSize: '0.74rem', color: '#A9B89F', marginTop: '2px' }}>
                  {isDetectingSatellite
                    ? 'Scanning 11 orbital nodes • Precision ±3m'
                    : 'Auto-detects your apartment society & floor orientation'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDetectSatelliteLocation}
              disabled={isDetectingSatellite}
              className="btn btn-terracotta btn-sm"
              style={{
                fontSize: '0.78rem',
                padding: '8px 14px',
                whiteSpace: 'nowrap'
              }}
            >
              {isDetectingSatellite ? 'Scanning...' : '🛰️ Detect GPS'}
            </button>
          </div>

          {/* Pincode Input */}
          <form onSubmit={handlePincodeSubmit} style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <MapPin size={16} color="var(--color-terracotta)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                value={pincodeInput}
                onChange={(e) => setPincodeInput(e.target.value)}
                placeholder="Enter 6-digit Pincode (e.g. 201301, 122002)"
                style={{
                  width: '100%',
                  padding: '10px 12px 10px 38px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  outline: 'none',
                  fontSize: '0.86rem'
                }}
              />
            </div>
            <button type="submit" className="btn btn-secondary btn-sm">
              Search
            </button>
          </form>

          {/* Navigation Sub-Tabs (Societies vs Satellite Hubs vs Metros) */}
          <div style={{ display: 'flex', gap: '6px', marginBottom: '16px', borderBottom: '1px solid var(--color-border)', paddingBottom: '8px' }}>
            <button
              type="button"
              onClick={() => setActiveLocationTab('societies')}
              className={`filter-chip ${activeLocationTab === 'societies' ? 'active' : ''}`}
              style={{ fontSize: '0.78rem', padding: '6px 12px' }}
            >
              🏢 Societies ({SOCIETIES_MOCK.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveLocationTab('satellite')}
              className={`filter-chip ${activeLocationTab === 'satellite' ? 'active' : ''}`}
              style={{ fontSize: '0.78rem', padding: '6px 12px' }}
            >
              🛰️ Satellite Hubs & NCR ({SATELLITE_HUBS_MOCK.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveLocationTab('cities')}
              className={`filter-chip ${activeLocationTab === 'cities' ? 'active' : ''}`}
              style={{ fontSize: '0.78rem', padding: '6px 12px' }}
            >
              🏙️ Metros ({CITIES_MOCK.length})
            </button>
          </div>

          {/* TAB 1: Apartment Societies */}
          {activeLocationTab === 'societies' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '230px', overflowY: 'auto' }}>
              {SOCIETIES_MOCK.map(soc => {
                const isSelected = currentSociety.id === soc.id;
                return (
                  <button
                    key={soc.id}
                    onClick={() => handleSelectSociety(soc)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: 'var(--radius-md)',
                      background: isSelected ? 'var(--color-forest-pale)' : 'var(--bg-surface-subtle)',
                      border: `1px solid ${isSelected ? 'var(--color-forest)' : 'var(--color-border)'}`,
                      textAlign: 'left',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        background: isSelected ? 'var(--color-forest)' : '#FFFFFF',
                        color: isSelected ? '#FFFFFF' : 'var(--color-forest)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <Building size={16} />
                      </div>
                      <div>
                        <div style={{ fontSize: '0.88rem', fontWeight: '700', color: 'var(--color-forest)' }}>
                          {soc.name}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)' }}>
                          {soc.coords} • {soc.members} plant growers
                        </div>
                      </div>
                    </div>

                    {isSelected ? (
                      <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: 'var(--color-forest)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Check size={12} />
                      </div>
                    ) : (
                      <span style={{ fontSize: '0.72rem', color: 'var(--color-terracotta)', fontWeight: '600' }}>
                        {soc.distance}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* TAB 2: Satellite Hubs & Expressways */}
          {activeLocationTab === 'satellite' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '230px', overflowY: 'auto' }}>
              {SATELLITE_HUBS_MOCK.map(hub => (
                <button
                  key={hub.id}
                  onClick={() => handleSelectSatelliteHub(hub)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface-subtle)',
                    border: '1px solid var(--color-border)',
                    textAlign: 'left',
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--color-forest)'}
                  onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--color-border)'}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'var(--color-forest-pale)', color: 'var(--color-forest)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Radio size={15} />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.86rem', fontWeight: '700', color: 'var(--color-forest)' }}>
                        {hub.name}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)' }}>
                        GPS: {hub.lat}° N, {hub.lng}° E • {hub.range}
                      </div>
                    </div>
                  </div>

                  <span className="badge badge-sage" style={{ fontSize: '0.68rem' }}>
                    {hub.satellites}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* TAB 3: Metro Cities */}
          {activeLocationTab === 'cities' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {CITIES_MOCK.map(city => (
                <button
                  key={city.id}
                  onClick={() => handleSelectCity(city)}
                  style={{
                    padding: '10px 16px',
                    borderRadius: 'var(--radius-full)',
                    fontSize: '0.84rem',
                    fontWeight: currentCity.id === city.id ? '700' : '500',
                    background: currentCity.id === city.id ? 'var(--color-forest)' : 'var(--bg-surface-subtle)',
                    color: currentCity.id === city.id ? 'var(--bg-primary)' : 'var(--color-charcoal)',
                    border: '1px solid var(--color-border)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <MapPin size={13} /> {city.name}
                </button>
              ))}
            </div>
          )}

        </div>

      </div>
    </div>
  );
}
