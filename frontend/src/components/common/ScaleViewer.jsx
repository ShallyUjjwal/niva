import React, { useState } from 'react';
import { Ruler, User, Sofa, Maximize2, Sparkles, CheckCircle2 } from 'lucide-react';
import { assetUrl } from '../../lib/api';

export default function ScaleViewer({ plant }) {
  const [scaleMode, setScaleMode] = useState('human'); // 'human' | 'sofa' | 'balcony'

  if (!plant) return null;

  return (
    <div style={{
      background: 'var(--bg-surface-subtle)',
      borderRadius: 'var(--radius-lg)',
      padding: '24px',
      border: '1px solid var(--color-border)',
      marginTop: '20px'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '1.25rem' }}>📏</span>
            <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: 'var(--color-forest)' }}>
              How Big Will It Actually Be?
            </h4>
          </div>
          <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
            Real-world size reference to eliminate online shopping guesswork
          </p>
        </div>

        {/* Reference Mode Switcher */}
        <div style={{ display: 'flex', background: 'var(--bg-surface)', padding: '3px', borderRadius: 'var(--radius-full)', border: '1px solid var(--color-border)' }}>
          <button
            onClick={() => setScaleMode('human')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.8rem',
              fontWeight: '600',
              background: scaleMode === 'human' ? 'var(--color-forest)' : 'transparent',
              color: scaleMode === 'human' ? 'var(--bg-primary)' : 'var(--color-charcoal)',
              transition: 'all 0.2s ease',
            }}
          >
            <User size={14} /> Human Scale
          </button>

          <button
            onClick={() => setScaleMode('sofa')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.8rem',
              fontWeight: '600',
              background: scaleMode === 'sofa' ? 'var(--color-forest)' : 'transparent',
              color: scaleMode === 'sofa' ? 'var(--bg-primary)' : 'var(--color-charcoal)',
              transition: 'all 0.2s ease',
            }}
          >
            <Sofa size={14} /> Living Room
          </button>

          <button
            onClick={() => setScaleMode('balcony')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.8rem',
              fontWeight: '600',
              background: scaleMode === 'balcony' ? 'var(--color-forest)' : 'transparent',
              color: scaleMode === 'balcony' ? 'var(--bg-primary)' : 'var(--color-charcoal)',
              transition: 'all 0.2s ease',
            }}
          >
            <Maximize2 size={14} /> Balcony Ledge
          </button>
        </div>
      </div>

      {/* Visual Graphical Scale Stage */}
      <div style={{
        background: '#FFFFFF',
        borderRadius: 'var(--radius-md)',
        border: '1px solid rgba(24, 58, 42, 0.08)',
        padding: '24px 20px 16px 20px',
        position: 'relative',
        minHeight: '260px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
        overflow: 'hidden'
      }}>
        {/* Height grid lines */}
        <div style={{
          position: 'absolute',
          inset: '0',
          backgroundImage: 'linear-gradient(to top, rgba(24, 58, 42, 0.04) 1px, transparent 1px)',
          backgroundSize: '100% 30px',
          pointerEvents: 'none'
        }} />

        {/* Height Markers */}
        <div style={{ position: 'absolute', left: '16px', top: '16px', bottom: '30px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--color-charcoal-light)', fontWeight: '600', fontFamily: 'monospace' }}>
          <span>170 cm (Adult)</span>
          <span>120 cm (Mature)</span>
          <span>85 cm (Sofa Arm)</span>
          <span>45 cm (Arrives)</span>
          <span>0 cm (Floor)</span>
        </div>

        {/* Stage Content based on Mode */}
        <div style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          gap: '40px',
          position: 'relative',
          zIndex: 1,
          paddingLeft: '60px',
          paddingBottom: '8px'
        }}>
          {/* Reference Figure */}
          {scaleMode === 'human' && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{
                width: '64px',
                height: '190px',
                background: 'linear-gradient(180deg, #E2DDD5 0%, #CFC7BB 100%)',
                borderRadius: '32px 32px 6px 6px',
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-start',
                paddingTop: '10px'
              }}>
                <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: '#B8AEA0' }} />
                <span style={{ fontSize: '0.65rem', fontWeight: '700', color: '#5C554B', marginTop: '30px' }}>Adult</span>
                <span style={{ fontSize: '0.6rem', color: '#7C7469' }}>170 cm</span>
              </div>
              <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)', marginTop: '6px', fontWeight: '600' }}>Human Scale</span>
            </div>
          )}

          {scaleMode === 'sofa' && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{
                width: '140px',
                height: '95px',
                background: 'linear-gradient(180deg, #D4A373 0%, #BC8A5F 100%)',
                borderRadius: '12px 12px 4px 4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
                fontSize: '0.75rem',
                fontWeight: '600',
                boxShadow: 'inset 0 -10px 0 rgba(0,0,0,0.1)'
              }}>
                🛋️ 3-Seater Sofa
              </div>
              <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)', marginTop: '6px', fontWeight: '600' }}>Sofa (85 cm arm)</span>
            </div>
          )}

          {scaleMode === 'balcony' && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{
                width: '130px',
                height: '110px',
                border: '3px solid #6C757D',
                borderBottom: 'none',
                background: 'repeating-linear-gradient(90deg, transparent, transparent 18px, #6C757D 18px, #6C757D 21px)',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'center',
                paddingTop: '8px',
                borderRadius: '4px 4px 0 0'
              }}>
                <span style={{ background: '#343A40', color: '#FFFFFF', padding: '2px 6px', borderRadius: '4px', fontSize: '0.65rem', fontWeight: '700' }}>
                  Balcony Railing (105cm)
                </span>
              </div>
              <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)', marginTop: '6px', fontWeight: '600' }}>Apartment Railing</span>
            </div>
          )}

          {/* The Plant Visual Representation */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative' }}>
            {/* Dimension Callout Tag */}
            <div style={{
              position: 'absolute',
              top: '-32px',
              background: 'var(--color-forest)',
              color: '#FFFFFF',
              padding: '3px 10px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.72rem',
              fontWeight: '700',
              whiteSpace: 'nowrap',
              boxShadow: '0 2px 8px rgba(24, 58, 42, 0.3)',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              <Sparkles size={11} color="#A9B89F" /> {plant.currentHeightCm || '35–45 cm'}
            </div>

            {/* Plant Image in proportion */}
            <div style={{
              width: '80px',
              height: plant.size === 'Large' ? '120px' : plant.size === 'Medium' ? '85px' : '55px',
              position: 'relative',
              transition: 'all 0.3s ease'
            }}>
              <img
                src={assetUrl(plant.image)}
                alt={plant.name}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  filter: 'drop-shadow(0 6px 12px rgba(24, 58, 42, 0.25))'
                }}
              />
            </div>

            {/* Pot Base */}
            <div style={{
              width: '42px',
              height: '24px',
              background: '#9B5E3C',
              borderRadius: '2px 2px 8px 8px',
              marginTop: '-4px',
              boxShadow: '0 3px 6px rgba(0,0,0,0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFF',
              fontSize: '0.55rem',
              fontWeight: '700'
            }}>
              6" Pot
            </div>

            <span style={{ fontSize: '0.78rem', color: 'var(--color-forest)', marginTop: '8px', fontWeight: '700' }}>
              {plant.name}
            </span>
          </div>
        </div>

        {/* Floor Line */}
        <div style={{ width: '100%', height: '2px', background: 'var(--color-forest)', opacity: 0.2, marginTop: '4px' }} />
      </div>

      {/* Description Snippet */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '12px', marginTop: '16px' }}>
        <div style={{ background: '#FFFFFF', padding: '12px 14px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}>
          <span style={{ fontSize: '0.75rem', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '700' }}>
            Current Delivery Size
          </span>
          <div style={{ fontSize: '0.95rem', fontWeight: '700', color: 'var(--color-forest)', marginTop: '2px' }}>
            {plant.currentHeightCm || '35–45 cm tall'}
          </div>
          <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
            Delivered in a {plant.potSizeInches || '6-inch nursery planter'}.
          </p>
        </div>

        <div style={{ background: '#FFFFFF', padding: '12px 14px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}>
          <span style={{ fontSize: '0.75rem', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '700' }}>
            Expected Mature Size
          </span>
          <div style={{ fontSize: '0.95rem', fontWeight: '700', color: 'var(--color-terracotta)', marginTop: '2px' }}>
            {plant.matureHeightCm || '120–180 cm tall'}
          </div>
          <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
            Growth rate: {plant.growthRate || 'Fast'} in Indian climate.
          </p>
        </div>
      </div>

      {/* Practical Placement note */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', marginTop: '12px', background: 'rgba(24, 58, 42, 0.04)', padding: '10px 14px', borderRadius: 'var(--radius-sm)' }}>
        <CheckCircle2 size={16} color="var(--color-forest)" style={{ flexShrink: 0, marginTop: '2px' }} />
        <p style={{ fontSize: '0.8rem', color: 'var(--color-forest-dark)', lineHeight: '1.4' }}>
          <strong>Context Note: </strong>
          {scaleMode === 'human' && (plant.scaleComparison?.human || 'Stands around knee height upon delivery.')}
          {scaleMode === 'sofa' && (plant.scaleComparison?.sofa || 'Fits on a coffee table or floor adjacent to the couch.')}
          {scaleMode === 'balcony' && (plant.scaleComparison?.balcony || 'Fits along balcony ledges without crowding.')}
        </p>
      </div>
    </div>
  );
}
