import type {Account} from './api.ts';
import {categoryIcons} from './category-icons.ts';

/* The round picture of an account: its own logo, or one drawn here for its type. The name is always beside it, so it is
   decoration. The colours of the drawn ones are the same everywhere, as those of a logo are. */

/** The ground, and the drawing on it in white: 24 x 24, stroke 2, as in Icon.tsx. Landmark and hand-coins are from Lucide (licences.txt). */
const DRAWN: Record<Exclude<Account['accountType'], 'cash' | 'gold'>, [ground: string, path: string]> = {
  bank: ['#3f6ea8', categoryIcons.bank],
  card: ['#7a5aa6', 'M4 5.5h16A1.5 1.5 0 0 1 21.5 7v10a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 17V7A1.5 1.5 0 0 1 4 5.5zM2.5 10h19M6 14.5h3.5'],
  loan: ['#a35f2c', categoryIcons.money],
  other: ['#66707c', 'M18.5 8V6A1.5 1.5 0 0 0 17 4.5H5A2 2 0 0 0 5 8.5H19A1.5 1.5 0 0 1 20.5 10V18A1.5 1.5 0 0 1 19 19.5H5A2 2 0 0 1 3 17.5V6.5M16.5 14h.01'],
};
/** Two banknotes, and a coin with the sign of the baht in front of them. */
function Cash() {
  return <>
    <circle cx="24" cy="24" r="24" fill="#2f8f57"/>
    <g transform="rotate(-9 22 20)">
      <rect x="8" y="10" width="29" height="16" rx="2" fill="#8fd3a6" stroke="#1d6b3d" strokeWidth="1.2"/>
      <rect x="7" y="14" width="29" height="16" rx="2" fill="#dff5e4" stroke="#1d6b3d" strokeWidth="1.2"/>
      <circle cx="19.5" cy="22" r="4.4" fill="#4fae72"/>
      <path d="M10.5 17.5h2.5M10.5 26.5h2.5M30 17.5h2.5" stroke="#4fae72" strokeWidth="1.6" strokeLinecap="round"/>
    </g>
    <circle cx="32" cy="31" r="10.5" fill="#ffc93c" stroke="#a86a00" strokeWidth="1.4"/>
    <path d="M29.2 26.4h3.5a2.3 2.3 0 0 1 0 4.6h-3.5zm0 4.6h4a2.4 2.4 0 0 1 0 4.8h-4zM31.3 24.3v13.6" fill="none" stroke="#6b3d00" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
  </>;
}
/** Three bars of gold. */
function Gold() {
  return <>
    <circle cx="24" cy="24" r="24" fill="#5b4312"/>
    <g stroke="#8a5a00" strokeWidth="1.1" strokeLinejoin="round">
      <path d="M17.5 14h13l3 9h-19z" fill="#ffd95a"/>
      <path d="M9 25h13l3 9H6z" fill="#ffcf3d"/>
      <path d="M26 25h13l3 9H23z" fill="#f7bd26"/>
    </g>
    <path d="M19.6 16.6h8.8M11.2 27.6h8.6M28.2 27.6h8.6" stroke="#fff3c4" strokeWidth="1.5" strokeLinecap="round"/>
  </>;
}
export function AccountLogo({account: {logo, accountType}, large = false}: {account: Pick<Account, 'logo' | 'accountType'>; /** On the form, where it is chosen. */ large?: boolean}) {
  return <span className={large ? 'logo logo-large' : 'logo'} aria-hidden="true">{logo ? <img src={logo} alt="" decoding="sync"/>
    : <svg viewBox="0 0 48 48" aria-hidden="true">{accountType === 'cash' ? <Cash/> : accountType === 'gold' ? <Gold/> : <><circle cx="24" cy="24" r="24" fill={DRAWN[accountType][0]}/><path transform="translate(9.6 9.6) scale(1.2)" d={DRAWN[accountType][1]} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></>}</svg>}</span>;
}
/** In the same place, for what comes from loans: the icon of the loan app of the same environment. While the figure is on its way there is a spinner, so the words keep their place. */
export function LoanTile({waits = false}: {waits?: boolean}) {
  return waits ? <span className="logo logo-plain" aria-hidden="true"><span className="spinner"/></span> : <span className="logo" aria-hidden="true"><img src="/icons/loan.png" alt="" decoding="sync"/></span>;
}
