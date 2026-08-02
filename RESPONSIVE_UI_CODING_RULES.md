# Responsive UI Coding Rules

This document defines the mandatory standard for every UI change in the Nihongo project. Its goal is to ensure that a single codebase can automatically resize, reflow, and adapt appropriately across phones, tablets, laptops, desktops, and large displays.

The following requirement keywords are used:

- **MUST**: a mandatory requirement.
- **SHOULD**: may be skipped only when there is a clear technical reason.
- **MUST NOT**: a prohibited implementation pattern.

## 1. Core Principles

1. Every interface **MUST** be implemented mobile-first: base CSS targets small screens, then progressively enhances the layout with `min-width`.
2. Every feature **MUST** remain usable at every supported viewport size. Responsive design is not merely shrinking text or hiding content.
3. Layouts **MUST** adapt to the actual available content space. User-agent detection **MUST NOT** be used to choose a layout.
4. HTML **MUST** remain semantic, CSS owns presentation and layout, and JavaScript handles only behavior that CSS cannot provide.
5. Every responsive change **MUST** be tested in portrait, landscape, with long content, and with browser zoom.

## 2. Mandatory HTML Configuration

Every standalone page **MUST** include:

```html
<meta name="viewport" content="width=device-width, initial-scale=1">
```

Structural rules:

- Use `header`, `nav`, `main`, `section`, `aside`, `footer`, `button`, and `form` according to their semantic purpose.
- Actions **MUST** use `<button>`; navigation links **MUST** use `<a>`.
- Do not duplicate the same content into separate desktop and mobile elements when CSS can reflow one shared element.
- Every image **MUST** have an `alt` attribute; decorative images use `alt=""`.
- Every input **MUST** have a `label` or an equivalent accessible name.
- Lists, tables, and control groups **MUST** use an appropriate semantic structure.

## 3. Sizing System and Design Tokens

Repeated values **MUST** be defined as CSS custom properties. Colors, spacing, and radii **MUST NOT** be scattered as arbitrary values across files.

```css
:root {
    --page-max-width: 75rem;
    --page-gutter: clamp(1rem, 3vw, 2rem);
    --space-xs: 0.5rem;
    --space-sm: 0.75rem;
    --space-md: 1rem;
    --space-lg: 1.5rem;
    --space-xl: 2rem;
    --radius-sm: 0.5rem;
    --radius-md: 0.75rem;
    --radius-lg: 1rem;
    --text-sm: clamp(0.8125rem, 0.78rem + 0.15vw, 0.875rem);
    --text-base: clamp(0.9375rem, 0.9rem + 0.2vw, 1rem);
    --text-heading: clamp(1.5rem, 1.1rem + 2vw, 2.75rem);
}
```

Unit rules:

- Use `rem` for typography, spacing, radii, and component dimensions.
- Use `%`, `fr`, `minmax()`, `auto-fit`, `auto-fill`, and `clamp()` for fluid layouts.
- Use `dvh` or `svh` when a height must follow the mobile viewport.
- Use `px` only for thin borders, graphical details, or dimensions that must remain physically fixed.
- Primary font sizes **MUST NOT** use standalone `vw`; fluid sizes **MUST** be bounded with `clamp()`.

## 4. Container and Layout Rules

Standard page container:

```css
.page-container {
    width: min(100% - (2 * var(--page-gutter)), var(--page-max-width));
    margin-inline: auto;
}
```

Every layout **MUST** follow these rules:

- Wide horizontal sections must use a suitable `max-width` and `margin-inline: auto`.
- Flex items containing long text **MUST** use `min-width: 0`.
- Fluid grids **SHOULD** use:

```css
.responsive-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
    gap: clamp(0.75rem, 2vw, 1.5rem);
}
```

- Button rows and tab lists **MUST** support `flex-wrap`, intentional horizontal scrolling, or a column layout on narrow screens.
- `position: absolute` **MUST NOT** be used to build the primary page layout.
- Cards, modals, forms, and content regions **MUST NOT** use fixed widths.
- Negative margins **MUST NOT** be used as responsive layout fixes.

## 5. Standard Breakpoints

The project uses one consistent breakpoint system:

```css
/* Base mobile layout: below 30rem / 480px */

@media (min-width: 30rem) {
    /* Large phones */
}

@media (min-width: 48rem) {
    /* Tablets: 768px */
}

@media (min-width: 64rem) {
    /* Laptops and desktops: 1024px */
}

@media (min-width: 80rem) {
    /* Large displays: 1280px */
}
```

Breakpoint rules:

- Add a breakpoint only when content begins to break, not because a named device exists.
- Each component **SHOULD** use no more than two or three breakpoints.
- Related components **MUST** change layout at consistent breakpoints.
- Do not create many nearby breakpoints to patch individual screen widths.
- Components whose width changes independently from the viewport **SHOULD** use container queries:

```css
.card-list {
    container-type: inline-size;
}

@container (min-width: 40rem) {
    .card-content {
        grid-template-columns: 1fr 1fr;
    }
}
```

## 6. Width, Height, and Overflow

- Default to `width: 100%` combined with `max-width`; do not use a fixed `width`.
- Do not set a fixed `height` on containers holding text or dynamic data.
- Use `min-height` when a minimum visual shape is required.
- Full-screen mobile views **MUST** include a fallback:

```css
.full-screen-view {
    min-height: 100vh;
    min-height: 100dvh;
}
```

- `overflow: hidden` **MUST NOT** be used to conceal broken layouts or inaccessible content.
- Horizontal scrolling is allowed only for inherently wide data such as tables. The scrolling region **MUST** be visible, intentional, and touch-friendly.
- The full page **MUST NOT** produce unintended horizontal scrolling at any required test viewport.

## 7. Typography and Long Content

- Text content **MUST** be readable without manual zoom.
- Body text on mobile **MUST NOT** be smaller than `0.875rem`; form inputs **MUST NOT** be smaller than `1rem` to avoid automatic mobile browser zoom.
- Headings **MUST** use bounded `clamp()` values or controlled breakpoint sizes.
- Components containing names, email addresses, Japanese text, or long strings **MUST** provide one of these strategies: wrapping, `overflow-wrap: anywhere`, truncation with an accessible full-value mechanism, or an intentional scrolling region.
- Dynamic content **MUST NOT** use `white-space: nowrap` without an overflow strategy.
- Important content **MUST NOT** be hidden merely to make a layout fit.

## 8. Images, Video, SVG, and Icons

```css
img,
video,
svg {
    max-width: 100%;
    height: auto;
}
```

- Content images **MUST** have intrinsic dimensions or an `aspect-ratio` to prevent layout shift.
- Use `object-fit: cover` for image backgrounds and card thumbnails; use `contain` when the full asset must remain visible.
- Images **MUST NOT** be stretched out of their original aspect ratio.
- Interactive icons **MUST** be placed inside a control with a sufficient touch target; a standalone icon **MUST NOT** act as a button.

## 9. Buttons, Forms, Touch Interaction, and Hover

- Every primary touch target **MUST** be at least `2.75rem × 2.75rem` (44 × 44px).
- Touch targets **SHOULD** have at least `0.5rem` of separation.
- Mobile forms default to one column and may become multi-column only when enough space is available.
- Primary mobile actions **SHOULD** span the available row when this makes the action clearer.
- `hover` **MUST NOT** be the only way to reveal content or functionality.
- Every interactive control **MUST** provide a visible `:focus-visible` state.
- Mobile modals **MUST** fit within the viewport, allow their content to scroll, and keep the close action reachable.

### Prevent Sticky Hover on Touchscreens

On touch devices, tapping an element with a plain `:hover` rule can leave that hover state visually stuck until the user taps elsewhere. This is known as the mobile sticky-hover bug.

Every `:hover` rule **MUST** be wrapped in `@media (hover: hover)` so that hover styling is applied only on devices that genuinely support hovering:

```css
@media (hover: hover) {
    .button:hover {
        background-color: var(--color-primary-hover);
    }
}
```

Additional interaction rules:

- Base styles and `:active` feedback **MUST** remain usable on touch-only devices.
- `:focus-visible` **MUST** remain outside the hover-only media query so keyboard users always receive focus feedback.
- Do not use JavaScript to simulate or remove CSS hover state.
- Hybrid devices **MUST** retain full functionality even when hover capability changes.

## 10. Responsive JavaScript

CSS is the first choice. JavaScript may be used only when behavior must change; it **MUST NOT** be used merely to resize elements or reproduce CSS layout rules.

When JavaScript is truly required:

```javascript
const desktopQuery = window.matchMedia('(min-width: 64rem)');

function syncResponsiveBehavior(event) {
    const isDesktop = event.matches;
    // Change behavior only; do not write many inline styles.
}

syncResponsiveBehavior(desktopQuery);
desktopQuery.addEventListener('change', syncResponsiveBehavior);
```

Rules:

- Do not scatter `window.innerWidth` checks across multiple functions.
- Do not use user-agent detection to distinguish PC from mobile.
- Do not write many `element.style.*` properties; toggle clearly named classes instead.
- Event listeners **MUST** be cleaned up when a component is destroyed or reinitialized.
- User state **MUST NOT** be lost when the viewport changes.
- Orientation changes **MUST NOT** require a page reload.

## 11. Accessibility

- The interface **MUST** be fully operable with a keyboard.
- Focus order **MUST** follow the visual and logical order.
- Do not remove outlines unless an equivalent `:focus-visible` style is provided.
- Text and background colors **MUST** provide sufficient contrast.
- State **MUST NOT** be communicated by color alone; add an icon, text, or an appropriate ARIA attribute.
- Animation **MUST** respect:

```css
@media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
        scroll-behavior: auto !important;
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
    }
}
```

## 12. CSS Structure and Coding Rules

Use this order within each CSS file:

1. Component variables and tokens.
2. Base mobile layout.
3. Child elements.
4. `focus`, `active`, and `disabled` states.
5. Hover-capable rules inside `@media (hover: hover)`.
6. Breakpoints from smallest to largest.
7. Reduced-motion and accessibility exceptions.

Quality rules:

- Class names **MUST** describe purpose, not temporary position or color.
- Do not use `!important` unless a compatibility reason is documented.
- Do not nest selectors deeper than three levels.
- Do not add inline styles for new layout behavior.
- Do not duplicate the same responsive block across several files; extract shared tokens or utilities.
- New CSS **MUST NOT** affect components outside its intended scope.
- Do not fix responsive defects by shrinking an entire interface with `transform: scale()`.
- Plain, unguarded `:hover` selectors are prohibited.

## 13. Standard Responsive Component Pattern

```html
<section class="feature">
    <div class="feature__content">
        <div class="feature__copy">
            <h2 class="feature__title">A fluid heading</h2>
            <p class="feature__description">Content can grow without breaking the layout.</p>
        </div>
        <div class="feature__actions">
            <button class="feature__button" type="button">Action</button>
        </div>
    </div>
</section>
```

```css
.feature {
    container-type: inline-size;
    width: 100%;
}

.feature__content {
    display: grid;
    gap: clamp(1rem, 3vw, 2rem);
    min-width: 0;
    padding: clamp(1rem, 3vw, 2rem);
}

.feature__title {
    margin: 0;
    font-size: clamp(1.5rem, 1.1rem + 2vw, 2.75rem);
    overflow-wrap: anywhere;
}

.feature__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
}

.feature__button {
    min-height: 2.75rem;
    padding-inline: 1rem;
}

@media (hover: hover) {
    .feature__button:hover {
        background-color: var(--color-primary-hover);
    }
}

@container (min-width: 40rem) {
    .feature__content {
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
    }
}
```

## 14. Mandatory Test Matrix

Every UI change **MUST** be tested at least at:

| Viewport | Purpose |
|---|---|
| 320 × 568 | Small phone |
| 375 × 667 | Common phone |
| 430 × 932 | Large phone |
| 768 × 1024 | Portrait tablet |
| 1024 × 768 | Landscape tablet or small laptop |
| 1366 × 768 | Common laptop |
| 1440 × 900 | Desktop |

In addition to viewport sizes, testing **MUST** cover:

- Phone landscape orientation.
- Browser zoom at 200%.
- Content two to three times longer than normal.
- Names and strings without whitespace.
- The on-screen keyboard while entering data.
- Navigation using only Tab, Shift+Tab, Enter, Space, and arrow keys where appropriate.
- Reduced-motion mode.
- A touch device or touch emulation to confirm that hover styles do not remain stuck.
- No unintended horizontal scrolling.
- No content, button, or modal outside the viewport.

## 15. Definition of Done

A UI change is complete only when:

- [ ] The viewport meta tag is correct.
- [ ] Mobile is the base style and `min-width` breakpoints add enhancements.
- [ ] No fixed width or height breaks dynamic content.
- [ ] There is no unintended horizontal scrolling.
- [ ] Long content does not break the layout.
- [ ] Every primary control has a touch target of at least 44 × 44px.
- [ ] Hover styling is wrapped in `@media (hover: hover)` and does not stick on touchscreens.
- [ ] Hover, focus, active, and disabled states are appropriate.
- [ ] Functionality works with both keyboard and touch input.
- [ ] The mandatory viewport test matrix has been completed.
- [ ] No related JavaScript errors or HTML/CSS warnings are introduced.
- [ ] Existing UI and functionality remain intact.

If any item fails, the implementer **MUST** fix it or document the technical reason and the exact scope of the exception before handoff.
