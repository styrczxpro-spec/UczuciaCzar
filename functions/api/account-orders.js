import { accountOrders } from '../_shared/account.mjs';
export function onRequest({request,env}) { return accountOrders(request,env); }
