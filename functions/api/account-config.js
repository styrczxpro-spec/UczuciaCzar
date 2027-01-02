import { configResponse } from '../_shared/account.mjs';
export function onRequestGet({env}) { return configResponse(env); }
