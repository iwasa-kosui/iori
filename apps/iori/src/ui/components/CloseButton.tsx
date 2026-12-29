export const CloseButton = ({ onClick }: Readonly<{ onClick: () => void }>) => (
  <button
    type='button'
    onClick={onClick}
    aria-label='閉じる'
    class='-mr-2 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-md text-muted hover:text-ink'
  >
    <svg aria-hidden='true' class='h-5 w-5' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
      <path stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M6 18L18 6M6 6l12 12' />
    </svg>
  </button>
);
