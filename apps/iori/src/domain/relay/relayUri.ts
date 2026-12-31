import { z } from 'zod/v4';

import { Schema } from '../../helper/schema.ts';

export const RelayActorUriSym = Symbol('RelayActorUri');
const actorUriType = z.url().brand(RelayActorUriSym).describe('RelayActorUri');
export type RelayActorUri = z.output<typeof actorUriType>;
export const RelayActorUri = Schema.create<RelayActorUri, string>(actorUriType);

export const RelayInboxUrlSym = Symbol('RelayInboxUrl');
const inboxUrlType = z.url().brand(RelayInboxUrlSym).describe('RelayInboxUrl');
export type RelayInboxUrl = z.output<typeof inboxUrlType>;
export const RelayInboxUrl = Schema.create<RelayInboxUrl, string>(inboxUrlType);

export const RelayFollowUriSym = Symbol('RelayFollowUri');
const followUriType = z.url().brand(RelayFollowUriSym).describe('RelayFollowUri');
export type RelayFollowUri = z.output<typeof followUriType>;
export const RelayFollowUri = Schema.create<RelayFollowUri, string>(followUriType);

export const RelayKeyUriSym = Symbol('RelayKeyUri');
const keyUriType = z.url().brand(RelayKeyUriSym).describe('RelayKeyUri');
export type RelayKeyUri = z.output<typeof keyUriType>;
export const RelayKeyUri = Schema.create<RelayKeyUri, string>(keyUriType);
