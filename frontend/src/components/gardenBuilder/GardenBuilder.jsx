import React, { useState, useRef, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import { BUILDER_STEPS } from '../../data/categories';
import { PLANTS_DATA, POTS_AND_SUPPLIES } from '../../data/mockData';
import { getAllServices } from '../../lib/vendorServicesApi';
import { resolveBundleItems } from '../../lib/catalogResolve';
import { assetUrl } from '../../lib/api';
import { 
  Sparkles, 
  ArrowRight, 
  ArrowLeft, 
  Check, 
  ShoppingBag, 
  Wrench, 
  RotateCcw, 
  Sun,
  Ruler,
  SlidersHorizontal,
  Camera,
  Scan,
  CheckCircle2,
  Download,
  Plus,
  Trash2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { createGardenGeneration, GARDEN_AI_STAGES } from '../../lib/gardenAi';
import { notifyGardenGenerated, saveGardenGeneration } from '../../lib/gardenHistory';

export default function GardenBuilder() {
  const { addMultipleToCart, setIsBookingModalOpen, setActiveServiceForBooking } = useGarden();

  // Wizard Step State (1 to 7, then 8 for Result)
  const [currentStep, setCurrentStep] = useState(1);

  // User Selections
  const [selectedSpace, setSelectedSpace] = useState('balcony');
  const [selectedSunlight, setSelectedSunlight] = useState('medium');
  const [selectedSize, setSelectedSize] = useState('small');
  const [selectedTime, setSelectedTime] = useState('a-little');
  const [selectedStyle, setSelectedStyle] = useState('tropical');
  const [selectedBudget, setSelectedBudget] = useState('3000-5000');

  // Photo & AI Transformation States
  // photoFile is the ACTUAL image sent to the AI; photoPreview is for display.
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('/assets/balcony_before.jpg');
  const [stepError, setStepError] = useState(null);
  const [aiPhase, setAiPhase] = useState('idle'); // idle | generating | done | error
  const [aiStage, setAiStage] = useState(0);
  const [aiError, setAiError] = useState(null);
  const [aiResult, setAiResult] = useState(null); // { url, provider, model }
  // Installation lookup failure is shown next to the result actions.
  const [installNotice, setInstallNotice] = useState(null);

  // Customization state in result view
  const [customItems, setCustomItems] = useState(null);
  const [isCustomizing, setIsCustomizing] = useState(false);

  // Sample Balcony Starter Options
  const sampleBalconies = [
    { id: 'bare-noida', title: 'Bare Apartment Balcony (8x5 ft)', image: '/assets/balcony_before.jpg', tag: 'Standard High-Rise' },
    { id: 'window-ledge', title: 'Empty Living Window Grille', image: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=600&q=80', tag: 'Windowsill' },
    { id: 'sunlit-terrace', title: 'Open Rooftop Terrace Deck', image: 'https://images.unsplash.com/photo-1508615039623-a25605d2b022?auto=format&fit=crop&w=600&q=80', tag: 'Full Sun' },
  ];

  // Handle Photo Upload — keep the real File for the AI request and a
  // local preview for display. Nothing is "analyzed" up front; the AI
  // runs server-side when the wizard finishes.
  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setPhotoFile(file);
      setAiResult(null);
      const reader = new FileReader();
      reader.onload = (event) => setPhotoPreview(event.target.result);
      reader.readAsDataURL(file);
    }
  };

  // Sample images are remote — download them so the AI receives real
  // image bytes, then use them as the active photo.
  const selectSampleBalcony = async (sb) => {
    setPhotoPreview(sb.image);
    setAiResult(null);
    try {
      const res = await fetch(sb.image);
      const blob = await res.blob();
      setPhotoFile(new File([blob], `${sb.id}.jpg`, { type: blob.type || 'image/jpeg' }));
    } catch {
      setPhotoFile(null);
      setStepError('That sample could not be loaded — please upload your own photo instead.');
    }
  };

  // Step Advancement
  const handleNext = () => {
    if (currentStep < 7) {
      // The photo IS the space the AI recreates — block advancing without it.
      // Blocked validation is shown inline above the wizard buttons.
      if (currentStep === 6 && !photoFile) {
        setStepError('Add a photo of your space — upload one or pick a sample. The AI transforms your actual space.');
        return;
      }
      setStepError(null);
      setCurrentStep(prev => prev + 1);
    } else {
      generateGardenBundle();
      setCurrentStep(8);
      startAiGeneration();
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setStepError(null);
      setCurrentStep(prev => prev - 1);
    }
  };

  const handleReset = () => {
    setCurrentStep(1);
    setIsCustomizing(false);
    setCustomItems(null);
    setAiPhase('idle');
    setAiError(null);
  };

  // Generate tailored bundle based on choices
  // Build the curated bundle, then resolve every line against the live
  // catalog. A line with no catalog row (pots, soil, stands) can never be
  // delivered — sending it to checkout fails the WHOLE order server-side —
  // so it is shown as "Not in stock" and excluded from the cart. Resolved
  // lines take the LIVE catalog name and price; a static price is only a
  // guess and can drift (e.g. Monstera is listed in the DB at ₹799–950).
  const generateGardenBundle = async () => {
    let recommendedPlants = [];
    let recommendedSupplies = [];

    if (selectedSunlight === 'very-low' || selectedSunlight === 'low') {
      recommendedPlants = [
        { ...PLANTS_DATA.find(p => p.id === 'snake-plant-laurentii'), qty: 1 },
        { ...PLANTS_DATA.find(p => p.id === 'zz-plant-emerald'), qty: 1 },
        { ...PLANTS_DATA.find(p => p.id === 'money-plant-golden'), qty: 2 },
      ];
    } else if (selectedSunlight === 'direct-sun') {
      recommendedPlants = [
        { ...PLANTS_DATA.find(p => p.id === 'mogra-jasmine'), qty: 2 },
        { ...PLANTS_DATA.find(p => p.id === 'holy-tulsi-krishna'), qty: 1 },
        { ...PLANTS_DATA.find(p => p.id === 'areca-palm'), qty: 1 },
      ];
    } else {
      recommendedPlants = [
        { ...PLANTS_DATA.find(p => p.id === 'monstera-deliciosa'), qty: 1 },
        { ...PLANTS_DATA.find(p => p.id === 'areca-palm'), qty: 1 },
        { ...PLANTS_DATA.find(p => p.id === 'money-plant-golden'), qty: 2 },
      ];
    }

    if (selectedSize === 'medium' || selectedSize === 'large') {
      recommendedPlants.push({ ...PLANTS_DATA.find(p => p.id === 'peace-lily-sensai'), qty: 1 });
    }

    recommendedSupplies = [
      { id: 'pot-ceramic-sage-nordic', name: 'Nordic Sage Ceramic Planters', price: 799, qty: 2, image: POTS_AND_SUPPLIES[1].image },
      { id: 'soil-organic-potting-mix', name: 'NIVA Forest Potting Mix (5kg)', price: 299, qty: 2, image: POTS_AND_SUPPLIES[2].image },
    ];

    if (selectedBudget === '3000-5000' || selectedBudget === '5000-plus') {
      recommendedSupplies.push({ id: 'stand-tiered-metal-black', name: '3-Tier Balcony Stand', price: 1199, qty: 1, image: POTS_AND_SUPPLIES[3].image });
    }

    const initialBundle = [
      ...recommendedPlants.map(p => ({
        id: p.id,
        name: p.name,
        price: p.price,
        qty: p.qty || 1,
        image: p.image,
        itemType: 'plant',
      })),
      ...recommendedSupplies.map(s => ({
        id: s.id,
        name: s.name,
        price: s.price,
        qty: s.qty || 1,
        image: s.image,
        itemType: 'supply',
      }))
    ];

    try {
      const { available, unavailable } = await resolveBundleItems(initialBundle);
      setCustomItems([
        ...available.map(i => ({ ...i, enabled: true })),
        ...unavailable.map(i => ({ ...i, enabled: false })),
      ]);
    } catch {
      // Catalog unreachable: show the curated lines but mark them all
      // non-orderable rather than silently pushing unverifiable items into
      // the cart and the checkout.
      setCustomItems(initialBundle.map(i => ({ ...i, enabled: false, orderable: false })));
    }
  };

  // REAL AI transformation: the user's actual uploaded photo + their
  // actual wizard answers go to the server, which runs an image-to-image
  // model that preserves the original space. No local simulation.
  const startAiGeneration = async () => {
    if (!photoFile) {
      setAiPhase('error');
      setAiError({ message: 'Please upload a photo of your space (step 6) so the AI can transform it — or pick one of the sample spaces.' });
      return;
    }
    setAiPhase('generating');
    setAiStage(0);
    setAiError(null);
    const answers = {
      spaceType: selectedSpace,
      sunlight: selectedSunlight,
      size: selectedSize,
      maintenance: selectedTime,
      style: selectedStyle,
      budget: selectedBudget,
      density: 'balanced',
    };
    try {
      const result = await createGardenGeneration({
        imageFile: photoFile,
        answers,
        onStage: setAiStage,
      });

      // /recreate already writes the history row. If that write failed it
      // returns id: null — retry the explicit save so a design is never shown
      // and then silently lost on refresh.
      let saved = result;
      if (!saved?.id) {
        try {
          const record = await saveGardenGeneration({
            generatedImageUrl: saved.url,
            originalImageUrl: saved.inputImageUrl,
            provider: saved.provider,
            model: saved.model,
            answers,
          });
          if (record?.id) saved = { ...saved, id: record.id };
        } catch { /* the design is still usable; history simply has no row */ }
      }

      setAiResult(saved);
      setAiPhase('done');
      notifyGardenGenerated(saved);
      try { confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 } }); } catch (e) { /* decorative */ }
    } catch (err) {
      setAiPhase('error');
      setAiError(err);
    }
  };

  const capitalize = (str) => str ? str.charAt(0).toUpperCase() + str.slice(1).replace('-', ' ') : '';

  // Only enabled AND orderable lines are real: they carry a live catalog
  // price and can actually be delivered. Everything the customer is charged
  // for is derived from these — nothing is estimated or invented.
  const activeItems = customItems ? customItems.filter(i => i.enabled && i.orderable !== false) : [];
  const bundleTotal = activeItems.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const unavailableCount = customItems ? customItems.filter(i => i.orderable === false).length : 0;

  const toggleItemEnabled = (index) => {
    setCustomItems(prev => prev.map((item, idx) => idx === index ? { ...item, enabled: !item.enabled } : item));
  };

  const handleAddBundleToCart = () => {
    const bundleName = `${capitalize(selectedSize)} ${capitalize(selectedStyle)} ${capitalize(selectedSpace)} Set`;
    addMultipleToCart(activeItems, bundleName);
  };

  // Book a real installation service from an approved vendor. The catalog
  // is fetched at click time so the modal always opens on a live row (real
  // price, real service area) that the booking API can actually process —
  // never a static mock.
  const handleBookInstallation = async () => {
    setInstallNotice(null);
    try {
      const rows = await getAllServices();
      const install = rows.find((s) =>
        ['balcony_setup', 'terrace_setup', 'garden_maintenance'].includes(s.serviceKey)
      ) || rows.find((s) => s.serviceKey === 'plant_care_visit');
      if (!install) {
        setInstallNotice('Installation services are not available in your area yet — we are still onboarding setup partners.');
        return;
      }
      setActiveServiceForBooking(install);
      setIsBookingModalOpen(true);
    } catch {
      setInstallNotice('We could not load installation services right now. Please try again in a moment.');
    }
  };



  return (
    <div style={{ padding: '24px 0 60px 0' }}>
      <div className="container" style={{ maxWidth: '1020px' }}>
        
        {/* Wizard Header Bar */}
        <div style={{ textAlign: 'center', marginBottom: '32px' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: 'var(--color-forest-pale)',
            color: 'var(--color-forest)',
            padding: '6px 16px',
            borderRadius: 'var(--radius-full)',
            fontSize: '0.82rem',
            fontWeight: '700',
            marginBottom: '10px'
          }}>
            <Sparkles size={14} color="var(--color-terracotta)" />
            AI Balcony Transformation & Garden Builder
          </div>

          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.5rem', color: 'var(--color-forest)', lineHeight: '1.15' }}>
            {currentStep <= 7 ? 'Design & Visualize Your Urban Garden' : 'Your Balcony Transformed ✨'}
          </h1>
          <p style={{ fontSize: '1rem', color: 'var(--color-charcoal-muted)', marginTop: '6px' }}>
            {currentStep <= 7
              ? 'Upload your space, specify sunlight and style. We generate a photorealistic transformation onto your exact balcony.'
              : 'The AI recreated your exact space with your garden design applied.'}
          </p>

          {/* Progress Bar (Steps 1 to 7) */}
          {currentStep <= 7 && (
            <div style={{ marginTop: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{
                width: '100%',
                maxWidth: '460px',
                height: '6px',
                background: 'rgba(24, 58, 42, 0.1)',
                borderRadius: 'var(--radius-full)',
                overflow: 'hidden'
              }}>
                <div style={{
                  height: '100%',
                  width: `${(currentStep / 7) * 100}%`,
                  background: 'linear-gradient(90deg, var(--color-forest) 0%, var(--color-terracotta) 100%)',
                  borderRadius: 'var(--radius-full)',
                  transition: 'width 0.3s ease'
                }} />
              </div>
              <span style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-light)', fontWeight: '700', marginTop: '8px' }}>
                Step {currentStep} of 7 {currentStep === 6 ? '• 📷 Balcony Photo Upload' : ''}
              </span>
            </div>
          )}
        </div>

        {/* =========================================================================
            WIZARD STEPS 1 TO 7
           ========================================================================= */}
        {currentStep <= 7 && (
          <div style={{
            background: 'var(--bg-surface)',
            borderRadius: 'var(--radius-xl)',
            padding: '36px',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-md)'
          }} className="builder-step-card">

            {/* STEP 1: Space Location */}
            {currentStep === 1 && (
              <div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
                  1. Where are you growing?
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', marginBottom: '24px' }}>
                  Select the primary area you want to transform into greenery.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '14px' }}>
                  {BUILDER_STEPS.spaces.map(sp => {
                    const isSelected = selectedSpace === sp.id;
                    return (
                      <button
                        key={sp.id}
                        onClick={() => setSelectedSpace(sp.id)}
                        style={{
                          padding: '18px 16px',
                          borderRadius: 'var(--radius-md)',
                          background: isSelected ? 'var(--color-forest-pale)' : 'var(--bg-surface-subtle)',
                          border: `2px solid ${isSelected ? 'var(--color-forest)' : 'var(--color-border)'}`,
                          textAlign: 'left',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          transition: 'all 0.2s ease',
                          position: 'relative'
                        }}
                      >
                        {isSelected && (
                          <div style={{ position: 'absolute', top: '12px', right: '12px', width: '20px', height: '20px', borderRadius: '50%', background: 'var(--color-forest)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Check size={12} />
                          </div>
                        )}
                        <span style={{ fontSize: '1.75rem' }}>
                          {sp.id === 'balcony' ? '🌿' : sp.id === 'bedroom' ? '🛏️' : sp.id === 'living-room' ? '🛋️' : sp.id === 'kitchen' ? '🍳' : sp.id === 'window' ? '🪟' : sp.id === 'terrace' ? '🏢' : '💻'}
                        </span>
                        <div style={{ fontWeight: '700', fontSize: '1rem', color: 'var(--color-forest)' }}>
                          {sp.name}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', lineHeight: '1.35' }}>
                          {sp.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 2: Sunlight */}
            {currentStep === 2 && (
              <div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
                  2. How much sunlight does this spot get?
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', marginBottom: '24px' }}>
                  Sunlight is the #1 factor for plant survival in apartment buildings.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '14px' }}>
                  {BUILDER_STEPS.sunlight.map(sun => {
                    const isSelected = selectedSunlight === sun.id;
                    return (
                      <button
                        key={sun.id}
                        onClick={() => setSelectedSunlight(sun.id)}
                        style={{
                          padding: '18px 16px',
                          borderRadius: 'var(--radius-md)',
                          background: isSelected ? 'var(--color-forest-pale)' : 'var(--bg-surface-subtle)',
                          border: `2px solid ${isSelected ? 'var(--color-forest)' : 'var(--color-border)'}`,
                          textAlign: 'left',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                          position: 'relative'
                        }}
                      >
                        {isSelected && (
                          <div style={{ position: 'absolute', top: '12px', right: '12px', width: '20px', height: '20px', borderRadius: '50%', background: 'var(--color-forest)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Check size={12} />
                          </div>
                        )}
                        <Sun size={24} color={isSelected ? 'var(--color-terracotta)' : 'var(--color-forest)'} />
                        <div style={{ fontWeight: '700', fontSize: '1.05rem', color: 'var(--color-forest)', marginTop: '4px' }}>
                          {sun.name}
                        </div>
                        <div style={{ fontSize: '0.8rem', fontWeight: '600', color: 'var(--color-terracotta)' }}>
                          {sun.hours}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', lineHeight: '1.3' }}>
                          {sun.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 3: Space Dimensions */}
            {currentStep === 3 && (
              <div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
                  3. How much floor/ledge space is available?
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', marginBottom: '24px' }}>
                  Determines optimal pot sizes, multi-tier stands, and vertical hanging planters.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '14px' }}>
                  {BUILDER_STEPS.spaceSizes.map(sz => {
                    const isSelected = selectedSize === sz.id;
                    return (
                      <button
                        key={sz.id}
                        onClick={() => setSelectedSize(sz.id)}
                        style={{
                          padding: '20px 16px',
                          borderRadius: 'var(--radius-md)',
                          background: isSelected ? 'var(--color-forest-pale)' : 'var(--bg-surface-subtle)',
                          border: `2px solid ${isSelected ? 'var(--color-forest)' : 'var(--color-border)'}`,
                          textAlign: 'left',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          position: 'relative'
                        }}
                      >
                        {isSelected && (
                          <div style={{ position: 'absolute', top: '12px', right: '12px', width: '20px', height: '20px', borderRadius: '50%', background: 'var(--color-forest)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Check size={12} />
                          </div>
                        )}
                        <Ruler size={24} color="var(--color-forest)" />
                        <div style={{ fontWeight: '700', fontSize: '1.05rem', color: 'var(--color-forest)' }}>
                          {sz.name}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', lineHeight: '1.35' }}>
                          {sz.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 4: Time Commitment */}
            {currentStep === 4 && (
              <div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
                  4. How much time do you have for plant care?
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', marginBottom: '24px' }}>
                  Be honest! We will recommend hardy, unkillable plants if you have a busy schedule.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '14px' }}>
                  {BUILDER_STEPS.timeCommitments.map(tc => {
                    const isSelected = selectedTime === tc.id;
                    return (
                      <button
                        key={tc.id}
                        onClick={() => setSelectedTime(tc.id)}
                        style={{
                          padding: '22px 18px',
                          borderRadius: 'var(--radius-md)',
                          background: isSelected ? 'var(--color-forest-pale)' : 'var(--bg-surface-subtle)',
                          border: `2px solid ${isSelected ? 'var(--color-forest)' : 'var(--color-border)'}`,
                          textAlign: 'left',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          position: 'relative'
                        }}
                      >
                        {isSelected && (
                          <div style={{ position: 'absolute', top: '12px', right: '12px', width: '20px', height: '20px', borderRadius: '50%', background: 'var(--color-forest)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Check size={12} />
                          </div>
                        )}
                        <span style={{ fontSize: '2rem' }}>
                          {tc.id === 'almost-none' ? '⏳' : tc.id === 'a-little' ? '☕' : '🌿'}
                        </span>
                        <div style={{ fontWeight: '700', fontSize: '1.1rem', color: 'var(--color-forest)' }}>
                          {tc.name}
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', lineHeight: '1.4' }}>
                          {tc.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 5: Aesthetic Style */}
            {currentStep === 5 && (
              <div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
                  5. What's your desired garden vibe & style?
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', marginBottom: '24px' }}>
                  Determines foliage textures, planter materials, and the AI visual transformation render.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '14px' }}>
                  {BUILDER_STEPS.styles.map(sty => {
                    const isSelected = selectedStyle === sty.id;
                    return (
                      <button
                        key={sty.id}
                        onClick={() => setSelectedStyle(sty.id)}
                        style={{
                          padding: '18px 16px',
                          borderRadius: 'var(--radius-md)',
                          background: isSelected ? 'var(--color-forest-pale)' : 'var(--bg-surface-subtle)',
                          border: `2px solid ${isSelected ? 'var(--color-forest)' : 'var(--color-border)'}`,
                          textAlign: 'left',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                          position: 'relative'
                        }}
                      >
                        {isSelected && (
                          <div style={{ position: 'absolute', top: '12px', right: '12px', width: '20px', height: '20px', borderRadius: '50%', background: 'var(--color-forest)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Check size={12} />
                          </div>
                        )}
                        <div style={{ width: '24px', height: '24px', borderRadius: '6px', background: sty.color, border: '1px solid rgba(0,0,0,0.1)' }} />
                        <div style={{ fontWeight: '700', fontSize: '1.05rem', color: 'var(--color-forest)', marginTop: '4px' }}>
                          {sty.name}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', lineHeight: '1.35' }}>
                          {sty.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 6: BALCONY PHOTO UPLOAD & SPACE VISION */}
            {currentStep === 6 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <span className="badge badge-terracotta">AI Vision Step</span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)' }}>Upload Your Exact Balcony</span>
                </div>

                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
                  6. Add a photo of your current space
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', marginBottom: '24px' }}>
                  Upload a photo of your actual space. The AI recreates this exact space — same walls, railing and viewpoint — with your garden design applied.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: '24px', alignItems: 'flex-start' }} className="photo-step-grid">
                  
                  {/* Upload Box */}
                  <div>
                    <label style={{
                      border: '2px dashed var(--color-forest)',
                      borderRadius: 'var(--radius-lg)',
                      padding: '32px 20px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      background: 'var(--bg-surface-subtle)',
                      textAlign: 'center',
                      transition: 'all 0.2s ease',
                      position: 'relative'
                    }}>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileUpload}
                        style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
                      />
                      <div style={{ width: '54px', height: '54px', borderRadius: '50%', background: 'var(--color-forest)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '12px', boxShadow: '0 4px 12px rgba(24, 58, 42, 0.25)' }}>
                        <Camera size={24} />
                      </div>
                      <span style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-forest)' }}>
                        Upload Current Balcony Photo
                      </span>
                      <span style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '4px' }}>
                        Supports JPG, PNG from your phone camera or gallery
                      </span>
                    </label>

                    {/* Photo Ready Status Pill */}
                    {photoFile ? (
                      <div style={{
                        marginTop: '12px',
                        background: 'var(--color-forest-pale)',
                        padding: '10px 14px',
                        borderRadius: 'var(--radius-md)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: '0.8rem',
                        color: 'var(--color-forest)'
                      }}>
                        <CheckCircle2 size={16} />
                        <span>Photo ready — the AI will transform this exact space. Tap the upload box again to replace it.</span>
                      </div>
                    ) : (
                      <div style={{
                        marginTop: '12px',
                        background: '#FFF8EC',
                        border: '1px solid var(--color-terracotta)',
                        padding: '10px 14px',
                        borderRadius: 'var(--radius-md)',
                        fontSize: '0.8rem',
                        color: 'var(--color-terracotta)'
                      }}>
                        <span>Upload your own photo of the space — the AI recreates YOUR space, so a real photo gives the truest result.</span>
                      </div>
                    )}
                  </div>

                  {/* Selected / Current Preview */}
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', marginBottom: '8px' }}>
                      Current Selected Space Preview
                    </div>

                    <div style={{
                      position: 'relative',
                      height: '190px',
                      borderRadius: 'var(--radius-md)',
                      overflow: 'hidden',
                      border: '1px solid var(--color-border)',
                      marginBottom: '12px'
                    }}>
                      <img
                        src={assetUrl(photoPreview)}
                        alt="Current Space"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <span className="badge badge-glass" style={{ position: 'absolute', top: '10px', left: '10px' }}>
                        Before: Current Space
                      </span>
                    </div>

                    <span style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', display: 'block', marginBottom: '6px' }}>
                      Or choose a standard apartment sample:
                    </span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      {sampleBalconies.map(sb => (
                        <button
                          key={sb.id}
                          type="button"
                          onClick={() => selectSampleBalcony(sb)}
                          style={{
                            flex: 1,
                            padding: '6px',
                            borderRadius: 'var(--radius-sm)',
                            border: `1px solid ${photoPreview === sb.image ? 'var(--color-forest)' : 'var(--color-border)'}`,
                            background: photoPreview === sb.image ? 'var(--color-forest-pale)' : '#FFF',
                            fontSize: '0.72rem',
                            fontWeight: '600',
                            textAlign: 'center'
                          }}
                        >
                          {sb.tag}
                        </button>
                      ))}
                    </div>
                  </div>

                </div>
              </div>
            )}

            {/* STEP 7: Budget */}
            {currentStep === 7 && (
              <div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
                  7. What is your estimated budget?
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', marginBottom: '24px' }}>
                  We will curate the best possible value of plants, ceramic planters, stands, and soil.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '14px' }}>
                  {BUILDER_STEPS.budgets.map(bg => {
                    const isSelected = selectedBudget === bg.id;
                    return (
                      <button
                        key={bg.id}
                        onClick={() => setSelectedBudget(bg.id)}
                        style={{
                          padding: '22px 18px',
                          borderRadius: 'var(--radius-md)',
                          background: isSelected ? 'var(--color-forest-pale)' : 'var(--bg-surface-subtle)',
                          border: `2px solid ${isSelected ? 'var(--color-forest)' : 'var(--color-border)'}`,
                          textAlign: 'left',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          position: 'relative'
                        }}
                      >
                        {isSelected && (
                          <div style={{ position: 'absolute', top: '12px', right: '12px', width: '20px', height: '20px', borderRadius: '50%', background: 'var(--color-forest)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Check size={12} />
                          </div>
                        )}
                        <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                          {bg.label}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', lineHeight: '1.4' }}>
                          {bg.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {stepError && (
              <div
                role="alert"
                style={{
                  marginTop: '20px',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: '#fdecea',
                  border: '1px solid #f5c6c0',
                  color: '#b3261e',
                  fontSize: '0.82rem',
                }}
              >
                {stepError}
              </div>
            )}

            {/* Navigation Buttons Row */}
            <div
              className="wizard-nav"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: '36px',
                paddingTop: '24px',
                borderTop: '1px solid var(--color-border)'
              }}>
              <button
                onClick={handleBack}
                disabled={currentStep === 1}
                className="btn btn-secondary"
                style={{ opacity: currentStep === 1 ? 0.4 : 1, pointerEvents: currentStep === 1 ? 'none' : 'auto' }}
              >
                <ArrowLeft size={16} /> Back
              </button>

              <button
                onClick={handleNext}
                className="btn btn-primary btn-lg"
              >
                {currentStep === 7 ? (
                  <>Generate My Garden Design <Sparkles size={18} color="#D4A373" /></>
                ) : (
                  <>Continue <ArrowRight size={16} /></>
                )}
              </button>
            </div>

          </div>
        )}

        {/* =========================================================================
            STEP 8: GENERATED RESULT + INTERACTIVE BALCONY TRANSFORMATION STAGING STUDIO
           ========================================================================= */}
        {currentStep === 8 && customItems && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
            
            {/* Top Result Banner */}
            <div style={{
              background: 'linear-gradient(135deg, var(--color-forest) 0%, var(--color-forest-dark) 100%)',
              color: '#FFFFFF',
              borderRadius: 'var(--radius-xl)',
              padding: '36px 40px',
              boxShadow: 'var(--shadow-xl)',
              position: 'relative',
              overflow: 'hidden'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <span className="badge badge-sage">AI Recreated</span>
                <span style={{ fontSize: '0.78rem', color: '#A9B89F' }}>
                  {capitalize(selectedSpace)} • {capitalize(selectedSunlight)} Light • {capitalize(selectedTime)} Maintenance
                </span>
              </div>

              <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.4rem', color: '#F6F2E9', lineHeight: '1.2', marginBottom: '8px' }}>
                {capitalize(selectedSize)} {capitalize(selectedStyle)} {capitalize(selectedSpace)} Transformation
              </h2>

              <p style={{ fontSize: '0.95rem', color: '#D4DDD7', maxWidth: '640px', lineHeight: '1.5' }}>
                The AI has recreated your exact space — same walls, railing and viewpoint — with your garden design applied.
              </p>

              {/* Reset action */}
              <button
                onClick={handleReset}
                className="banner-reset"
                style={{
                  position: 'absolute',
                  top: '24px',
                  right: '24px',
                  color: '#A9B89F',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <RotateCcw size={14} /> Redesign Space
              </button>
            </div>

            {/* =========================================================================
                AI RESULT — real generation: staged progress, honest errors, retry
               ========================================================================= */}
            <div style={{
              background: 'var(--bg-surface)',
              borderRadius: 'var(--radius-xl)',
              padding: '32px',
              border: '1px solid var(--color-border)',
              boxShadow: 'var(--shadow-md)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                <Sparkles size={18} color="var(--color-terracotta)" />
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.55rem', color: 'var(--color-forest)' }}>
                  Your Transformed Space
                </h3>
              </div>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-muted)', marginBottom: '20px' }}>
                The AI recreates the exact space from your uploaded photo with your design answers applied.
              </p>

              {aiPhase === 'generating' && (
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '10px',
                  padding: '70px 20px',
                  background: 'var(--bg-surface-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px dashed var(--color-border)',
                  textAlign: 'center'
                }}>
                  <Scan size={24} className="animate-spin" color="var(--color-forest)" />
                  <div style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--color-forest)' }}>
                    {GARDEN_AI_STAGES[Math.min(aiStage, GARDEN_AI_STAGES.length - 1)]}
                  </div>
                  <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', maxWidth: '420px' }}>
                    Real image generation can take up to a minute — please keep this tab open.
                  </p>
                </div>
              )}

              {aiPhase === 'error' && (
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: '4px',
                  padding: '28px',
                  background: '#FDF3EF',
                  border: '1px solid var(--color-terracotta)',
                  borderRadius: 'var(--radius-lg)'
                }}>
                  <strong style={{ fontSize: '0.98rem', color: 'var(--color-terracotta)' }}>
                    We couldn’t recreate this space.
                  </strong>
                  <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal)', margin: '4px 0 14px' }}>
                    {aiError?.code === 'AI_NOT_CONFIGURED'
                      ? (aiError?.message || 'Image generation is not configured on this server yet. NIVA does not show simulated designs, so no render is displayed.')
                      : aiError?.code === 'AI_QUOTA_EXHAUSTED'
                        ? (aiError?.message || 'The AI provider has no credits left. Top up and retry.')
                        : (aiError?.message || 'Please try again.')}
                  </p>
                  {aiError?.code === 'AI_NOT_CONFIGURED' ? (
                    <button onClick={handleReset} className="btn btn-secondary btn-sm">
                      <RotateCcw size={14} /> Back to Builder
                    </button>
                  ) : (                    <button onClick={startAiGeneration} className="btn btn-primary btn-sm">
                      <RotateCcw size={14} /> Retry
                    </button>
                  )}
                </div>
              )}

              {aiPhase === 'done' && aiResult?.url && (
                <>
                  <div style={{
                    position: 'relative',
                    borderRadius: 'var(--radius-lg)',
                    overflow: 'hidden',
                    border: '1px solid var(--color-border)',
                    boxShadow: 'var(--shadow-xl)',
                    background: '#183A2A'
                  }}>
                    <img
                      src={assetUrl(aiResult.imageUrl || aiResult.url)}
                      alt="Your space transformed by AI"
                      style={{ width: '100%', display: 'block', maxHeight: '520px', objectFit: 'cover' }}
                    />
                    <span className="badge badge-glass" style={{ position: 'absolute', top: '16px', left: '16px', fontWeight: '800' }}>
                      ✨ AI TRANSFORMED
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '14px' }}>
                    <a href={assetUrl(aiResult.imageUrl || aiResult.url)} download target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                      <Download size={14} /> View / Download
                    </a>
                    <button onClick={startAiGeneration} className="btn btn-secondary btn-sm">
                      <RotateCcw size={14} /> Regenerate
                    </button>
                  </div>
                  <p style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-light)', marginTop: '10px' }}>
                    Generated with {aiResult.provider || 'AI'} · {aiResult.model || 'image model'} from your uploaded photo — original space preserved.
                  </p>
                </>
              )}
            </div>

            {/* Recommended Items Checklist & Action Bar */}
            <div style={{
              background: 'var(--bg-surface)',
              borderRadius: 'var(--radius-xl)',
              padding: '32px',
              border: '1px solid var(--color-border)',
              boxShadow: 'var(--shadow-md)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.45rem', color: 'var(--color-forest)' }}>
                    Your Curated Garden Items ({activeItems.length} items)
                  </h3>
                  <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)' }}>
                    Toggle items on or off to tailor the bundle to your exact preference.
                  </p>
                </div>

                <button
                  onClick={() => setIsCustomizing(!isCustomizing)}
                  className="btn btn-secondary btn-sm"
                >
                  <SlidersHorizontal size={14} /> {isCustomizing ? 'Done Customizing' : 'Customize Bundle'}
                </button>
              </div>

              {/* Items List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '28px' }}>
                {customItems.map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 16px',
                      borderRadius: 'var(--radius-md)',
                      background: item.enabled ? 'var(--bg-surface-subtle)' : '#F5F5F5',
                      border: `1px solid ${item.enabled ? 'var(--color-border)' : 'transparent'}`,
                      opacity: item.enabled ? 1 : 0.5,
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      {isCustomizing && item.orderable !== false && (
                        <input
                          type="checkbox"
                          checked={item.enabled}
                          onChange={() => toggleItemEnabled(idx)}
                          style={{ width: '18px', height: '18px', accentColor: 'var(--color-forest)', cursor: 'pointer' }}
                        />
                      )}
                      <img
                        src={assetUrl(item.image)}
                        alt={item.name}
                        style={{ width: '52px', height: '52px', borderRadius: 'var(--radius-sm)', objectFit: 'cover' }}
                      />
                      <div>
                        <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-forest)' }}>
                          {item.qty > 1 ? `${item.qty}x ` : ''}{item.name}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: item.orderable === false ? '#B3261E' : 'var(--color-charcoal-muted)' }}>
                          {item.orderable === false
                            ? 'Not in stock — not included in your bundle'
                            : (item.itemType === 'plant' ? '🌱 Plant in nursery pot' : '🪴 Garden essential')}
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      {item.orderable === false ? (
                        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#B3261E' }}>Not in stock</span>
                      ) : (
                        <>
                          <div style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                            ₹{item.price * item.qty}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)' }}>
                            (₹{item.price} each)
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Total & Action CTAs */}
              <div style={{
                background: 'var(--color-forest-pale)',
                borderRadius: 'var(--radius-lg)',
                padding: '24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '20px'
              }}>
                <div>
                  <span style={{ fontSize: '0.78rem', color: 'var(--color-forest-dark)', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '700' }}>
                    Bundle Cost (live catalog prices)
                  </span>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginTop: '2px' }}>
                    <span style={{ fontSize: '2rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                      ₹{bundleTotal.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-charcoal-muted)' }}>
                    Free delivery to your society included
                    {unavailableCount > 0 && ` · ${unavailableCount} item${unavailableCount > 1 ? 's' : ''} not in stock, excluded`}
                  </span>
                </div>

                <div className="result-actions" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  <button
                    onClick={handleAddBundleToCart}
                    disabled={activeItems.length === 0}
                    className="btn btn-primary btn-lg"
                    style={{
                      boxShadow: activeItems.length === 0 ? 'none' : '0 6px 20px rgba(24, 58, 42, 0.35)',
                      opacity: activeItems.length === 0 ? 0.55 : 1,
                      cursor: activeItems.length === 0 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <ShoppingBag size={18} /> Add Entire Garden to Cart
                  </button>

                  <button
                    onClick={handleBookInstallation}
                    className="btn btn-terracotta btn-lg"
                    style={{
                      boxShadow: '0 6px 20px rgba(155, 94, 60, 0.35)',
                    }}
                  >
                    <Wrench size={18} /> Book Installation (+₹1,499)
                  </button>
                </div>
                {installNotice && (
                  <div
                    role="alert"
                    style={{
                      flexBasis: '100%',
                      padding: '10px 14px',
                      borderRadius: 'var(--radius-md)',
                      background: '#fdecea',
                      border: '1px solid #f5c6c0',
                      color: '#b3261e',
                      fontSize: '0.82rem',
                    }}
                  >
                    {installNotice}
                  </div>
                )}
              </div>

            </div>

          </div>
        )}

      </div>

      <style>{`
        @media (max-width: 768px) {
          .photo-step-grid {
            grid-template-columns: 1fr !important;
          }
          .wizard-nav {
            gap: 10px;
          }
          .wizard-nav .btn {
            padding: 10px 14px;
            font-size: 0.85rem;
            gap: 6px;
          }
          .banner-reset {
            position: static !important;
            display: inline-flex;
            margin-top: 14px;
          }
          .result-actions {
            flex-direction: column;
          }
          .result-actions .btn {
            width: 100%;
            white-space: normal;
            padding: 10px 14px;
            font-size: 0.88rem;
          }
        }
      `}</style>
    </div>
  );
}
