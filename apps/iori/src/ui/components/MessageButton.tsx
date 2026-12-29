import { NavIcon } from './NavIcon.tsx';
import { MAIL } from './navIcons.ts';
import { iconButtonClass } from './styles.ts';

type Props = Readonly<{
  disabled: boolean;
  onClick: () => unknown;
}>;

export const MessageButton = ({ disabled, onClick }: Props) => (
  <button
    type='button'
    onClick={onClick}
    disabled={disabled}
    class={iconButtonClass(false)}
    title='メッセージ'
    aria-label='メッセージ'
  >
    <NavIcon paths={MAIL} class='h-5 w-5' />
  </button>
);
