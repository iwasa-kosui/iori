type Props = Readonly<{
  disabled: boolean;
  onClick: () => unknown;
}>;

export const MessageButton = ({ disabled, onClick }: Props) => (
  <button
    type='button'
    onClick={onClick}
    disabled={disabled}
    class='flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-md text-muted hover:text-ink disabled:opacity-50'
    title='メッセージ'
    aria-label='メッセージ'
  >
    <svg
      xmlns='http://www.w3.org/2000/svg'
      class='h-5 w-5'
      fill='none'
      viewBox='0 0 24 24'
      stroke='currentColor'
      stroke-width='2'
    >
      <path
        stroke-linecap='round'
        stroke-linejoin='round'
        d='M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z'
      />
    </svg>
  </button>
);
