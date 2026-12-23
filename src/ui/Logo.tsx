/** Contour rings around a summit; the same drawing as public/icon.svg */
export function Logo() {
  return (
    <svg class="logo" viewBox="0 0 40 40" role="img" aria-label="Trainer App">
      <path class="ring" d="M20 2C30 2 39 9 38 20S31 37 20 38 3 32 2 22 9 2 20 2Z" />
      <path class="ring" d="M22 9c7 0 11 5 10 12s-7 10-13 9-10-5-9-11 6-10 12-10Z" />
      <path class="peak" d="M21 14l6 10H15Z" />
    </svg>
  );
}
