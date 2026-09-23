import React from 'react';

/*
 * NIVA brand system — the "NIVA sprig".
 * A young stem reaching toward the light, drawn from the existing NIVA palette
 * (forest #183A2A, sage #A9B89F, terracotta #C47D54, cream #F6F2E9).
 * Custom botanical mark — deliberately not a generic stock leaf.
 *
 *  <NivaGlyph />    bare botanical mark (transparent background)
 *  <NivaSymbol />   mark on the rounded forest tile (icon / favicon / app tile)
 *  <NivaWordmark /> the NIVA wordmark in the brand serif
 *  <NivaLogo />     horizontal lockup (symbol + wordmark + optional tagline)
 */

const C = {
  forest: '#183A2A',
  forestLight: '#24553E',
  sage: '#A9B89F',
  terracotta: '#C47D54',
  cream: '#F6F2E9',
};

export function NivaGlyph({ size = 22, ...rest }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {/* stem */}
      <path
        d="M15 39 C15 30.5, 17.5 24.5, 23.5 19.5"
        stroke={C.sage}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* primary leaf — reaching up-left */}
      <path
        d="M23.5 19.5 C16.5 19.5, 11.5 14.5, 11.5 6 C20 6, 23.5 11, 23.5 19.5 Z"
        fill={C.sage}
      />
      {/* secondary leaf — smaller, warm accent */}
      <path
        d="M23.5 27 C27.5 27, 30.5 24, 30.5 18.5 C26 18.5, 23.5 21.8, 23.5 27 Z"
        fill={C.terracotta}
      />
      {/* the light it grows toward */}
      <circle cx="33.5" cy="9" r="2.7" fill={C.cream} />
    </svg>
  );
}

export function NivaSymbol({ size = 38, radius = 10, ...rest }) {
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: `linear-gradient(135deg, ${C.forest} 0%, ${C.forestLight} 100%)`,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
      {...rest}
    >
      <NivaGlyph size={Math.round(size * 0.66)} />
    </span>
  );
}

export function NivaWordmark({ size = '1.3rem', color = C.forest, weight = 800, spacing = '0.08em', style, ...rest }) {
  return (
    <span
      style={{
        fontFamily: "var(--font-serif, 'Playfair Display', Georgia, serif)",
        fontSize: size,
        fontWeight: weight,
        color,
        letterSpacing: spacing,
        lineHeight: 1,
        ...style,
      }}
      {...rest}
    >
      NIVA
    </span>
  );
}

export default function NivaLogo({
  size = 38,
  wordSize = '1.35rem',
  wordColor,
  tagline,
  tagColor,
  style,
}) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, ...style }}>
      <NivaSymbol size={size} />
      <span style={{ display: 'inline-flex', flexDirection: 'column', textAlign: 'left' }}>
        <NivaWordmark size={wordSize} color={wordColor} />
        {tagline && (
          <span
            style={{
              display: 'block',
              fontSize: '0.6rem',
              color: tagColor,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              marginTop: 2,
            }}
          >
            {tagline}
          </span>
        )}
      </span>
    </span>
  );
}
