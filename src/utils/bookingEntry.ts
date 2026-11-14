/** A saved pickup address selects its country; a delivery address cannot. */
export function hasPickupAddress(address: {address?: string | null; city?: string | null; country?: string | null} | null | undefined) {
 return Boolean(address?.address?.trim() && address?.city?.trim() && address?.country?.trim());
}
export function keyboardOverlap(viewBottom: number, keyboardTop: number) {
 return Number.isFinite(viewBottom) && Number.isFinite(keyboardTop) && keyboardTop > 0 ? Math.max(0,viewBottom-keyboardTop) : 0;
}
export function addressMatchesCountry(country?:string,code?:string,postcode?:string) {
 if(!country||!code)return true;
 return /ireland/i.test(country) ? code.toUpperCase()==='IE'||(code.toUpperCase()==='GB'&&/^BT/i.test(postcode||'')) : code.toUpperCase()==='GB';
}
