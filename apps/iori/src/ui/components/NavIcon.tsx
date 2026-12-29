export const NavIcon = ({ paths, class: className }: Readonly<{ paths: readonly string[]; class: string }>) => (
  <svg
    aria-hidden='true'
    class={`flex-shrink-0 ${className}`}
    fill='none'
    stroke='currentColor'
    stroke-width='1.7'
    viewBox='0 0 24 24'
  >
    {paths.map((d) => <path key={d} stroke-linecap='round' stroke-linejoin='round' d={d} />)}
  </svg>
);
