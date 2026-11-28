import React from 'react';
import LegalPage, { LegalSection } from './LegalPage';

// Privacy Policy — written strictly from what the codebase does, verified by
// a code audit on 26 October 2026. Statements we cannot verify from the code
// (retention schedule, legal bases, rights workflow) are marked
// "⚠ needs professional review" instead of being invented.
const AUDIT_DATE = '26 October 2026';

export default function PrivacyPolicy() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated={AUDIT_DATE}
      footerNote="Privacy questions or data requests: support@niva.in. We reply within one working day (same channel as the rest of NIVA support)."
    >
      <LegalSection title="Who we are">
        <p style={{ margin: 0 }}>
          NIVA is operated by <strong>NIVA Living Technologies Pvt. Ltd.</strong> — the plants,
          garden services and community marketplace you are using. In this policy, “NIVA”, “we”
          and “us” mean that company. Contact: <strong>support@niva.in</strong>.
        </p>
      </LegalSection>

      <LegalSection title="What we collect, and where it comes from">
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: '0.88rem' }}>
          <li>
            <strong>Account details</strong> — email address, full name and phone number you give at
            sign-up or in your profile, plus a profile image URL if you add one. Your password is
            stored only as a salted bcrypt hash; NIVA never stores or logs your plain-text password.
          </li>
          <li>
            <strong>Orders and delivery</strong> — the items, quantities and prices you order, your
            delivery address (flat/tower, society, city), your chosen delivery slot, order status
            and payment method.
          </li>
          <li>
            <strong>Saved addresses</strong> — only if you tick “save this address” at checkout
            while signed in.
          </li>
          <li>
            <strong>Cart and wishlist</strong> — kept in your browser before sign-in and merged into
            your account when you sign in.
          </li>
          <li>
            <strong>Reviews, comments and community posts</strong> — whatever you type, plus any
            images you upload (stored on NIVA's own server).
          </li>
          <li>
            <strong>Enquiries to vendors</strong> — your message and how you would like to be
            contacted.
          </li>
          <li>
            <strong>Waitlist sign-ups</strong> — name, phone, email, society, city, sector and any
            note you add when your area is not served yet.
          </li>
          <li>
            <strong>Garden Builder input</strong> — the photo you upload and your wizard answers,
            used to generate a design (see “AI generation” below).
          </li>
          <li>
            <strong>Location</strong> — your chosen city/society is stored in your browser. Precise
            GPS coordinates are read <em>only</em> when you press “Use my current location”, and are
            sent once to our server to find the nearest listed society; that endpoint uses them for
            the distance calculation only and does not write them to the database.
          </li>
          <li>
            <strong>Technical data</strong> — like any web service, our servers and hosting
            provider process IP address, request time and device/browser metadata to deliver pages.
            We also use IP address (and email) for login/signup rate limiting, and IP addresses are
            never used for advertising by NIVA.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Payments">
        <p style={{ margin: 0 }}>
          NIVA is currently in <strong>test payment mode</strong>: no live payment gateway is
          connected, no gateway keys are stored and <strong>your card, UPI or net-banking
          credentials are never collected by NIVA</strong>. Checkout records the method you picked
          (Cash on Delivery, UPI, card or net banking) and the order's payment status; online
          options are shown as test-mode and charge nothing. Cash-on-delivery orders are paid
          directly to the delivery person.
        </p>
      </LegalSection>

      <LegalSection title="AI generation in the Garden Builder">
        <p style={{ margin: 0 }}>
          When you run the Garden Builder, the photo you uploaded and your answers are sent from
          our server to an image-generation provider — <strong>Leonardo AI</strong> first, with{' '}
          <strong>Hugging Face</strong> as fallback — to create your design. Your photo is therefore
          processed by those third parties under their own terms. The uploaded image and the result
          are stored on NIVA's server and linked to your account so you can revisit them.
          <strong> ⚠ Needs professional review:</strong> a lawful basis and vendor agreement for
          sending user photos to these AI providers must be confirmed before launch.
        </p>
      </LegalSection>

      <LegalSection title="How we use your data">
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: '0.88rem' }}>
          <li>To run the service you asked for: accounts, cart, checkout, delivery, orders, reviews, community and support.</li>
          <li>To show your order and booking history and let vendors fulfil your orders (the vendor who fulfils an order receives its details and delivery address).</li>
          <li>To keep the service secure: password verification, expiring sign-in tokens, rate limiting on sign-in/sign-up, and request security headers.</li>
          <li>To answer support requests sent to support@niva.in.</li>
        </ul>
        <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', lineHeight: 1.6 }}>
          <strong>⚠ Needs professional review:</strong> NIVA does not sell personal data and no code
          path transmits your data to an advertising network. Confirm this as a formal company
          position, plus the lawful bases under the DPDP Act 2023, before publication.
        </p>
      </LegalSection>

      <LegalSection title="Who we share it with">
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: '0.88rem' }}>
          <li>The vendor fulfilling your order or booking (order items, address, contact details).</li>
          <li>AI providers used by the Garden Builder (photo + answers), as described above.</li>
          <li>Our hosting and infrastructure providers — the planned deployment runs the API on
            Render and the frontend on Vercel (see <code>render.yaml</code> and{' '}
            <code>frontend/vercel.json</code>), each of which processes requests and logs.</li>
          <li>Google Fonts and Unsplash, which serve typefaces and demonstration imagery (no personal
            data is submitted to them by us — see the Cookie Policy).</li>
        </ul>
        <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', lineHeight: 1.6 }}>
          <strong>⚠ Needs professional review:</strong> processor agreements, cross-border transfer
          position and any statutory disclosure obligations.
        </p>
      </LegalSection>

      <LegalSection title="Cookies and local storage">
        <p style={{ margin: 0 }}>
          NIVA sets no cookies. Sign-in, cart and preferences live in your browser's storage, and
          optional storage is controlled by the consent banner you can reopen from the footer. Full
          detail — every key, its purpose and its lifetime — is in our{' '}
          <a href="#/cookies" style={{ color: 'var(--color-forest)', fontWeight: 600 }}>Cookie Policy</a>.
        </p>
      </LegalSection>

      <LegalSection title="Security">
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: '0.88rem' }}>
          <li>Passwords hashed with bcrypt (salted, cost 10); plain-text passwords are never stored or logged.</li>
          <li>Signed JWTs with an expiry (7 days by default) and a server-side secret; the current role is re-checked against the database on every authenticated request.</li>
          <li>Rate limiting on sign-in and sign-up, keyed so one user cannot lock others out.</li>
          <li>Security headers (helmet), CORS restricted to the configured frontend origin in
            production, and uploaded files served as inert bytes (no script execution).</li>
          <li>API responses return generic errors — no stack traces, tokens or configuration values.</li>
        </ul>
        <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', lineHeight: 1.6 }}>
          <strong>⚠ Needs professional review:</strong> production must be served over HTTPS (TLS is
          terminated by the hosting platform) with HSTS enabled, and the deployment must set a real
          <code>JWT_SECRET</code>, <code>ALLOWED_ORIGIN</code> and <code>TRUST_PROXY_HOPS</code> —
          the backend refuses to boot in production without the first two.
        </p>
      </LegalSection>

      <LegalSection title="Retention and deletion">
        <p style={{ margin: 0 }}>
          We keep your account and order records while your account exists, so your order history,
          wishlist and community posts keep working. You can clear the browser-side data yourself at
          any time (Cookie Policy → controlling storage). To ask us to delete your account and its
          data, email <strong>support@niva.in</strong>.{' '}
          <strong>⚠ Needs professional review:</strong> NIVA does not yet have a documented retention
          schedule or a verified deletion workflow — both must be defined and tested before launch.
        </p>
      </LegalSection>

      <LegalSection title="Your rights">
        <p style={{ margin: 0 }}>
          If you are in India, the Digital Personal Data Protection Act, 2023 (and its rules, which
          are still being notified) is expected to give you rights of access, correction, erasure,
          grievance redressal and the ability to withdraw consent. You can exercise your choices
          today directly in the product: change or withdraw cookie consent from the footer, edit
          your profile, remove items from your cart and wishlist, or clear site data in your
          browser. <strong>⚠ Needs professional review:</strong> the exact rights wording, the
          nomination/grievance-officer details and the response timeline must be confirmed by
          counsel; this page makes no claim of compliance with any law or certification.
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p style={{ margin: 0 }}>
          NIVA is a shopping and services marketplace aimed at adults; we do not knowingly design it
          for children and we do not run any children-directed advertising.{' '}
          <strong>⚠ Needs professional review:</strong> age assurance and children's-data handling
          under the DPDP Act must be confirmed by counsel.
        </p>
      </LegalSection>

      <LegalSection title="Changes to this policy">
        <p style={{ margin: 0 }}>
          This page is rewritten whenever the code's data practices change, and the “last reviewed”
          date shows when it was last checked against the codebase. Major changes will be announced
          in the product before they take effect. <strong>⚠ Needs professional review:</strong>{' '}
          the notification mechanism itself.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
