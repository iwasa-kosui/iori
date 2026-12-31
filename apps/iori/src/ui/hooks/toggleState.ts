/** confirmed はサーバーが最後に受け付けた値、wanted は最後に指定された値 */
export type ToggleState =
  | Readonly<{ kind: 'resting'; confirmed: boolean; wanted: boolean }>
  | Readonly<{ kind: 'sending'; confirmed: boolean; wanted: boolean }>;

type Resting = Extract<ToggleState, { kind: 'resting' }>;
type Sending = Extract<ToggleState, { kind: 'sending' }>;

const isSettled = (state: ToggleState): boolean => state.wanted === state.confirmed;

export const ToggleState = {
  start: (value: boolean): Resting => ({ kind: 'resting', confirmed: !value, wanted: value }),
  want: (state: ToggleState, value: boolean): ToggleState => ({ ...state, wanted: value }),
  send: (state: ToggleState): Sending => ({ ...state, kind: 'sending' }),
  accept: (state: ToggleState): Resting => ({ ...state, kind: 'resting', confirmed: !state.confirmed }),
  reject: (state: ToggleState): Resting => ({ ...state, kind: 'resting' }),
  isSettled,
  /** 指定されたのに、まだ1度も送っていない値 */
  unsent: (state: ToggleState): boolean | undefined =>
    (state.kind === 'sending') === isSettled(state) ? state.wanted : undefined,
} as const;
