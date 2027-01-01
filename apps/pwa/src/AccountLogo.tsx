import type {Account} from './api.ts';
import {categoryIcons} from './category-icons.ts';

/* The round picture of an account: its own logo, or one drawn here for its type. The name is always beside it, so it is
   decoration. The colours of the drawn ones are the same everywhere, as those of a logo are. */

/** The ground, and the drawing on it in white: 24 x 24, stroke 2, as in Icon.tsx. Landmark and hand-coins are from Lucide (licences.txt). */
const DRAWN: Record<Exclude<Account['accountType'], 'cash'>, [ground: string, path: string]> = {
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
export function AccountLogo({account: {logo, accountType}, large = false}: {account: Pick<Account, 'logo' | 'accountType'>; /** On the form, where it is chosen. */ large?: boolean}) {
  return <span className={large ? 'logo logo-large' : 'logo'} aria-hidden="true">{logo ? <img src={logo} alt="" decoding="sync"/>
    : <svg viewBox="0 0 48 48" aria-hidden="true">{accountType === 'cash' ? <Cash/> : <><circle cx="24" cy="24" r="24" fill={DRAWN[accountType][0]}/><path transform="translate(9.6 9.6) scale(1.2)" d={DRAWN[accountType][1]} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></>}</svg>}</span>;
}
/** The same place in a row that is no account. */
export function RoundTile({icon}: {icon: keyof typeof categoryIcons}) {
  return <span className="logo logo-plain" aria-hidden="true"><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={categoryIcons[icon]}/></svg></span>;
}
/** The icon of the loan app of the same environment. It turns while the figure is on its way, so the words keep their place. */
export function LoanTile({waits}: {waits: boolean}) {
  return waits ? <span className="logo logo-plain" aria-hidden="true"><span className="spinner"/></span> : <span className="logo" aria-hidden="true"><img src="/icons/loan.png" alt="" decoding="sync"/></span>;
}
