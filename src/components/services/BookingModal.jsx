import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { X, Calendar, Clock, MapPin, Sparkles, ShieldCheck, Check } from 'lucide-react';

export default function BookingModal() {
  const { 
    isBookingModalOpen, 
    setIsBookingModalOpen, 
    activeServiceForBooking, 
    currentSociety, 
    currentCity, 
    bookService 
  } = useGarden();

  const [selectedDate, setSelectedDate] = useState('Tomorrow');
  const [selectedTimeSlot, setSelectedTimeSlot] = useState('10:00 AM – 12:00 PM');
  const [specialNotes, setSpecialNotes] = useState('');
  const [selectedSpaceType, setSelectedSpaceType] = useState('Balcony (4x8 ft)');

  if (!isBookingModalOpen || !activeServiceForBooking) return null;

  const service = activeServiceForBooking;

  const handleSubmitBooking = (e) => {
    e.preventDefault();
    bookService({
      service,
      date: selectedDate,
      timeSlot: selectedTimeSlot,
      spaceType: selectedSpaceType,
      notes: specialNotes,
    });
  };

  return (
    <div className="modal-overlay" onClick={() => setIsBookingModalOpen(false)}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '580px' }}>
        
        {/* Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div>
            <span className="badge badge-forest">{service.badge || 'Urban Service'}</span>
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.45rem', color: 'var(--color-forest)', marginTop: '4px' }}>
              Schedule {service.title}
            </h3>
          </div>
          <button onClick={() => setIsBookingModalOpen(false)} style={{ padding: '6px' }}>
            <X size={20} color="var(--color-charcoal-light)" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmitBooking} style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* Service Summary Card */}
          <div style={{
            background: 'var(--bg-surface-subtle)',
            borderRadius: 'var(--radius-md)',
            padding: '16px',
            border: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <div>
              <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-forest)' }}>
                {service.title}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
                Est. Duration: {service.duration} • 100% Satisfaction Guarantee
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '1.3rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                ₹{service.price}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--color-charcoal-light)' }}>
                Pay after service
              </div>
            </div>
          </div>

          {/* 1. Date Selection */}
          <div>
            <label className="form-label">1. Choose Date</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
              {['Today (Express)', 'Tomorrow', 'This Saturday'].map(d => (
                <button
                  type="button"
                  key={d}
                  onClick={() => setSelectedDate(d)}
                  style={{
                    padding: '10px 8px',
                    borderRadius: 'var(--radius-md)',
                    border: `1px solid ${selectedDate === d ? 'var(--color-forest)' : 'var(--color-border)'}`,
                    background: selectedDate === d ? 'var(--color-forest-pale)' : 'var(--bg-surface)',
                    color: selectedDate === d ? 'var(--color-forest)' : 'var(--color-charcoal)',
                    fontWeight: selectedDate === d ? '700' : '500',
                    fontSize: '0.84rem',
                    textAlign: 'center'
                  }}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Time Slot */}
          <div>
            <label className="form-label">2. Select Time Slot</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
              {['09:00 AM – 11:00 AM', '02:00 PM – 04:00 PM', '05:00 PM – 07:00 PM'].map(slot => (
                <button
                  type="button"
                  key={slot}
                  onClick={() => setSelectedTimeSlot(slot)}
                  style={{
                    padding: '10px 8px',
                    borderRadius: 'var(--radius-md)',
                    border: `1px solid ${selectedTimeSlot === slot ? 'var(--color-forest)' : 'var(--color-border)'}`,
                    background: selectedTimeSlot === slot ? 'var(--color-forest-pale)' : 'var(--bg-surface)',
                    color: selectedTimeSlot === slot ? 'var(--color-forest)' : 'var(--color-charcoal)',
                    fontWeight: selectedTimeSlot === slot ? '700' : '500',
                    fontSize: '0.78rem',
                    textAlign: 'center'
                  }}
                >
                  {slot}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Address & Society Confirmation */}
          <div>
            <label className="form-label">3. Service Location</label>
            <div style={{
              background: 'var(--bg-surface-subtle)',
              borderRadius: 'var(--radius-md)',
              padding: '12px 14px',
              border: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.85rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <MapPin size={16} color="var(--color-terracotta)" />
                <span>{currentSociety.name}, {currentCity.name}</span>
              </div>
              <span className="badge badge-sage">Gate Pass Ready</span>
            </div>
          </div>

          {/* Notes for Gardener */}
          <div>
            <label className="form-label">Notes for Master Mali (Optional)</label>
            <input
              type="text"
              value={specialNotes}
              onChange={(e) => setSpecialNotes(e.target.value)}
              placeholder="e.g. Tower 4, Flat 1102. Please bring extra vermicompost."
              className="form-input"
              style={{ fontSize: '0.84rem' }}
            />
          </div>

          {/* Submit Action */}
          <div style={{ paddingTop: '8px' }}>
            <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%', justifyContent: 'center' }}>
              Confirm Booking & Track Gardener 🛵
            </button>
          </div>

        </form>

      </div>
    </div>
  );
}
