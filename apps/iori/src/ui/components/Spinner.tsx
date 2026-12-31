export const Spinner = ({ class: className = 'h-5 w-5' }: { class?: string }) => (
  <svg class={`animate-spin ${className}`} viewBox='0 0 24 24' aria-hidden='true'>
    <circle class='opacity-20' cx='12' cy='12' r='9' stroke='currentColor' stroke-width='2.5' fill='none' />
    <path
      class='opacity-80'
      d='M21 12a9 9 0 0 0-9-9'
      stroke='currentColor'
      stroke-width='2.5'
      stroke-linecap='round'
      fill='none'
    />
  </svg>
);
