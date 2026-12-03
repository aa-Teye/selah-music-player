// Where the login token is kept on the website and the computer app: the browser's storage
// for Selah's own address (other websites cannot read it).
const store = () => (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null);

export async function readSecret(key) {
  const s = store();
  return s ? s.getItem(key) : null;
}
export async function saveSecret(key, value) {
  const s = store();
  if (s) s.setItem(key, value);
}
export async function removeSecret(key) {
  const s = store();
  if (s) s.removeItem(key);
}
