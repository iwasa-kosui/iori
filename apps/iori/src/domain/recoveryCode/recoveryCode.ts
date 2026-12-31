import type { RA } from '@iwasa-kosui/result';
import { z } from 'zod/v4';

import { Schema } from '../../helper/schema.ts';
import { AggregateEvent, type DomainEvent } from '../aggregate/event.ts';
import type { Agg } from '../aggregate/index.ts';
import type { Instant } from '../instant/instant.ts';
import { UserId } from '../user/userId.ts';

// Crockford の base32。読み間違えやすい I L O U を使わない
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 16;
const GROUP_LENGTH = 4;
const SET_SIZE = 10;

const RecoveryCodeSym = Symbol('RecoveryCode');
const codeZodType = z.string().regex(new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`)).brand(RecoveryCodeSym)
  .describe('RecoveryCode');
export type RecoveryCode = z.output<typeof codeZodType>;

const FormattedRecoveryCodeSym = Symbol('FormattedRecoveryCode');
const formattedZodType = z.string().brand(FormattedRecoveryCodeSym).describe('FormattedRecoveryCode');
export type FormattedRecoveryCode = z.output<typeof formattedZodType>;

const RecoveryCodeHashSym = Symbol('RecoveryCodeHash');
const hashZodType = z.string().regex(/^[0-9a-f]{64}$/).brand(RecoveryCodeHashSym).describe('RecoveryCodeHash');
export type RecoveryCodeHash = z.output<typeof hashZodType>;

const RecoveryCodeIdSym = Symbol('RecoveryCodeId');
const idZodType = z.uuid().brand(RecoveryCodeIdSym).describe('RecoveryCodeId');
export type RecoveryCodeId = z.output<typeof idZodType>;
export const RecoveryCodeId = Schema.create<RecoveryCodeId, string>(idZodType);

const RecoveryCodeCountSym = Symbol('RecoveryCodeCount');
const countZodType = z.number().int().nonnegative().brand(RecoveryCodeCountSym).describe('RecoveryCodeCount');
export type RecoveryCodeCount = z.output<typeof countZodType>;
export const RecoveryCodeCount = Schema.create<RecoveryCodeCount, number>(countZodType);

/** 1バイトの下位5ビットを1文字にするので、偏りは出ない */
const fromRandom = (random: Uint8Array): RecoveryCode =>
  codeZodType.parse(Array.from(random.slice(0, CODE_LENGTH), (byte) => ALPHABET[byte & 31]).join(''));

const format = (code: RecoveryCode): FormattedRecoveryCode =>
  formattedZodType.parse(code.match(new RegExp(`.{${GROUP_LENGTH}}`, 'g'))!.join('-'));

const normalize = (input: unknown): unknown =>
  typeof input === 'string'
    ? input.toUpperCase().replace(/[\s-]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1')
    : input;

const parse = Schema.create<RecoveryCode, unknown>(z.preprocess(normalize, codeZodType)).parse;

const hash = async (code: RecoveryCode): Promise<RecoveryCodeHash> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return hashZodType.parse(Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(''));
};

export const RecoveryCode = {
  fromRandom,
  format,
  parse,
  hash,
  randomLength: CODE_LENGTH,
  setSize: SET_SIZE,
} as const;

export type StoredRecoveryCode = Readonly<{
  codeId: RecoveryCodeId;
  userId: UserId;
  codeHash: RecoveryCodeHash;
  createdAt: Instant;
}>;

export type RecoveryCodeAggregate = Agg.Aggregate<UserId, 'recoveryCode', Readonly<{ userId: UserId }>>;
type RecoveryCodeEvent<TEventName extends string, TEventPayload extends Record<string, unknown>> = DomainEvent<
  RecoveryCodeAggregate,
  undefined,
  TEventName,
  TEventPayload
>;
const RecoveryCodeEvent = AggregateEvent.createFactory<RecoveryCodeAggregate>('recoveryCode');

export type RecoveryCodesIssued = RecoveryCodeEvent<
  'recoveryCode.issued',
  Readonly<{ userId: UserId; count: RecoveryCodeCount }>
>;
export type RecoveryCodeUsed = RecoveryCodeEvent<'recoveryCode.used', Readonly<{ userId: UserId }>>;
export type RecoveryCodesConfirmed = RecoveryCodeEvent<'recoveryCode.confirmed', Readonly<{ userId: UserId }>>;

export type IssuedRecoveryCodes = Readonly<{
  codes: ReadonlyArray<FormattedRecoveryCode>;
  stored: ReadonlyArray<StoredRecoveryCode>;
  event: RecoveryCodesIssued;
  issuedAt: Instant;
}>;

export type RecoveryCodeSeed = Readonly<{ codeId: RecoveryCodeId; random: Uint8Array }>;

const issue =
  (now: Instant) => async (userId: UserId, seeds: ReadonlyArray<RecoveryCodeSeed>): Promise<IssuedRecoveryCodes> => {
    const generated = seeds.map((seed) => ({ codeId: seed.codeId, code: fromRandom(seed.random) }));
    const stored = await Promise.all(
      generated.map(async ({ codeId, code }) => ({ codeId, userId, codeHash: await hash(code), createdAt: now })),
    );
    return {
      codes: generated.map(({ code }) => format(code)),
      stored,
      issuedAt: now,
      event: RecoveryCodeEvent.create(
        userId,
        undefined,
        'recoveryCode.issued',
        { userId, count: RecoveryCodeCount.orThrow(stored.length) },
        now,
      ),
    };
  };

const used = (now: Instant) => (userId: UserId): RecoveryCodeUsed =>
  RecoveryCodeEvent.create(userId, undefined, 'recoveryCode.used', { userId }, now);

const confirmed = (now: Instant) => (userId: UserId): RecoveryCodesConfirmed =>
  RecoveryCodeEvent.create(userId, undefined, 'recoveryCode.confirmed', { userId }, now);

export const RecoveryCodeSet = {
  issue,
  used,
  confirmed,
} as const;

export type RecoveryCodeStatus = Readonly<{
  remaining: RecoveryCodeCount;
  lastUsedAt: Instant | null;
  confirmation: 'confirmed' | 'unconfirmed';
}>;

/** 応答が届かず利用者がコードを見ていない場合があるので、保存を確認するまで未確認とする */
export const RecoveryCodeStatus = {
  of: (
    { unconfirmed, ...status }: Readonly<{
      remaining: RecoveryCodeCount;
      lastUsedAt: Instant | null;
      unconfirmed: RecoveryCodeCount;
    }>,
  ): RecoveryCodeStatus => ({ ...status, confirmation: unconfirmed > 0 ? 'unconfirmed' : 'confirmed' }),
} as const;

export type RecoveryCodesReplacedError = Readonly<{ type: 'RecoveryCodesReplacedError'; message: string }>;
export const RecoveryCodesReplacedError = {
  create: (): RecoveryCodesReplacedError => ({
    type: 'RecoveryCodesReplacedError',
    message: 'The recovery codes have been replaced.',
  }),
} as const;

export type RecoveryCodesConfirmedStore = Readonly<{
  store: (
    confirmation: Readonly<{ confirmed: RecoveryCodesConfirmed; issuedAt: Instant }>,
  ) => RA<void, RecoveryCodesReplacedError>;
}>;

export type RecoveryCodeStatusResolver = Agg.Resolver<UserId, RecoveryCodeStatus>;
