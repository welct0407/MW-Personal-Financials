import {createElement, Fragment, type ReactNode} from 'react';
import {type Label, useLanguage} from './language.tsx';

/* What the screens for accounts and transactions say, English then Thai. {x} is filled in. Amounts read "250 THB" or
   "12.50 USD"; screen readers hear the name of the currency. {rate} is always two amounts, "1,000 JPY = 235 THB". */
export const words = {
  // Add and edit sheet
  addTransaction: ['Add Transaction', 'เพิ่มรายการ'], // name of the "+" button
  addExpense: ['Add Expense', 'เพิ่มรายจ่าย'], addIncome: ['Add Income', 'เพิ่มรายรับ'], addTransfer: ['Add Transfer', 'เพิ่มการโอน'],
  editExpense: ['Edit Expense', 'แก้ไขรายจ่าย'], editRefund: ['Edit Refund', 'แก้ไขเงินคืน'], editIncome: ['Edit Income', 'แก้ไขรายรับ'],
  editTransfer: ['Edit Transfer', 'แก้ไขการโอน'], editOpening: ['Edit Opening Balance', 'แก้ไขยอดเริ่มต้น'], editCorrection: ['Edit Correction', 'แก้ไขการปรับยอด'],
  kind: ['Kind', 'ประเภท'], expense: ['Expense', 'รายจ่าย'], income: ['Income', 'รายรับ'], transfer: ['Transfer', 'โอน'],
  amount: ['Amount', 'จำนวนเงิน'], currency: ['Currency of This Amount', 'สกุลเงินของจำนวนนี้'],
  category: ['Category', 'หมวดหมู่'], more: ['More', 'เพิ่มเติม'], account: ['Account', 'บัญชี'], date: ['Date', 'วันที่'], note: ['Note', 'บันทึกช่วยจำ'],
  refund: ['Refund', 'ได้เงินคืน'], refundNote: ['Money back for something bought.', 'เงินที่ได้คืนจากของที่ซื้อ'],
  saveAmount: ['Save {amount}', 'บันทึก {amount}'], saveRefund: ['Save Refund {amount}', 'บันทึกเงินคืน {amount}'],
  from: ['From', 'จาก'], amountSent: ['Amount Sent', 'จำนวนที่โอนออก'], amountReceived: ['Amount Received', 'จำนวนที่ได้รับ'],
  noAccounts: ['Add an account first.', 'เพิ่มบัญชีก่อน'], oneAccount: ['A transfer needs two accounts.', 'การโอนต้องมีสองบัญชี'],
  tooBig: ['The amount is too large.', 'จำนวนเงินมากเกินไป'], future: ['Choose today or an earlier date.', 'เลือกวันนี้หรือวันก่อนหน้า'],
  // Another currency
  charged: ['Charged to {account}', 'ตัดจาก {account}'], paidInto: ['Paid Into {account}', 'เข้า {account}'], // paidInto: income and refund
  estimate: ['Estimate', 'ยอดประมาณ'],
  estimateOn: ['Based on your last {currency} entry. Correct it when the bank shows the real amount.', 'คิดจากรายการ {currency} ครั้งล่าสุด แก้ไขได้เมื่อธนาคารแสดงยอดจริง'],
  firstTime: ['First time with {currency}. Enter the amount your bank shows, or your best guess.', 'ใช้ {currency} เป็นครั้งแรก กรอกยอดที่ธนาคารแสดง หรือประมาณเอง'],
  bahtValue: ['Value in Baht', 'มูลค่าเป็นบาท'], bahtNote: ['Used only for totals in baht.', 'ใช้สำหรับยอดรวมเป็นบาทเท่านั้น'],
  // Transactions
  show: ['Show', 'แสดง'], allAccounts: ['All Accounts', 'ทุกบัญชี'], estimates: ['Estimates', 'ยอดประมาณ'], deletedItems: ['Deleted', 'รายการที่ลบ'],
  today: ['Today', 'วันนี้'], yesterday: ['Yesterday', 'เมื่อวาน'],
  refundTag: ['Refund', 'เงินคืน'], opening: ['Opening Balance', 'ยอดเริ่มต้น'], correction: ['Balance Correction', 'ปรับยอด'],
  transferNames: ['{from} → {to}', '{from} → {to}'], transferSpoken: ['Transfer from {from} to {to}', 'โอนจาก {from} ไปยัง {to}'],
  transferTo: ['Transfer to {account}', 'โอนไปยัง {account}'], transferFrom: ['Transfer from {account}', 'โอนจาก {account}'],
  showMore: ['Show More', 'แสดงเพิ่มเติม'], loading: ['Loading', 'กำลังโหลด'],
  none: ['No Transactions', 'ยังไม่มีรายการ'], noneHere: ['Nothing to Show', 'ไม่มีรายการที่จะแสดง'],
  loadFailed: ['Unable to load transactions.', 'โหลดรายการไม่ได้'],
  // Spoken before the amount, visually hidden
  spokenOut: ['Out', 'เงินออก'], spokenIn: ['In', 'เงินเข้า'], spokenMinus: ['minus', 'ติดลบ'],
  // After a change
  saved: ['Saved {amount}', 'บันทึก {amount} แล้ว'], deleteTransaction: ['Delete Transaction', 'ลบรายการ'],
  deleted: ['Transaction deleted', 'ลบรายการแล้ว'], restored: ['Transaction restored', 'กู้คืนรายการแล้ว'],
  // Accounts
  editAccount: ['Edit', 'แก้ไข'], balance: ['Balance', 'ยอดคงเหลือ'], owed: ['Owed', 'ยอดหนี้'], inCredit: ['In Credit', 'ชำระเกิน'],
  available: ['Available', 'มีเงินอยู่'], overdrawn: ['Overdrawn', 'ติดลบ'], balanceIs: ['Balance Is', 'สถานะยอด'],
  setOpening: ['Set Opening Balance', 'ตั้งยอดเริ่มต้น'], amountOwed: ['Amount Owed', 'ยอดหนี้'], optional: ['Optional', 'ไม่บังคับ'],
  asOf: ['As Of', 'ณ วันที่'], openingNote: ['Add only what happens after this balance.', 'เพิ่มเฉพาะรายการที่เกิดหลังจากยอดนี้'],
  openingFailed: ['Account added. Its opening balance was not saved.', 'เพิ่มบัญชีแล้ว แต่ยังไม่ได้บันทึกยอดเริ่มต้น'],
  correctBalance: ['Correct Balance', 'ปรับยอดให้ตรง'], realBalance: ['Real Balance', 'ยอดจริง'], appShows: ['The app shows {amount}.', 'ในแอปแสดง {amount}'],
  willRecord: ['A correction of {amount} will be saved.', 'จะบันทึกการปรับยอด {amount}'],
  // Every account belongs to one person, who alone sees it here
  currencyFixed: ['Currency can’t be changed.', 'เปลี่ยนสกุลเงินไม่ได้'],
  archiveWithBalance: ['{account} still has {amount}.', '{account} ยังมียอด {amount}'], archiveWithDebt: ['{account} still owes {amount}.', '{account} ยังมียอดหนี้ {amount}'],
  // Transfer to another person: recorded for both, changed by the sender only
  transferToWho: ['Transfer To', 'โอนให้'], you: ['You', 'ตัวเอง'], toAccount: ['To Account', 'เข้าบัญชี'],
  transferShared: ['{name} will see this transfer, with its amount, date and note, but not your account. It changes {name}’s balance too.', '{name} จะเห็นการโอนนี้พร้อมจำนวนเงิน วันที่ และบันทึกช่วยจำ แต่ไม่เห็นบัญชีของคุณ ยอดของ {name} จะเปลี่ยนด้วย'],
  theirAccountsFailed: ['Unable to load {name}’s accounts.', 'โหลดบัญชีของ {name} ไม่ได้'], theirAccountsNone: ['{name} has no accounts yet.', '{name} ยังไม่มีบัญชี'],
  theirAccountGone: ['This account is no longer available. Choose another.', 'บัญชีนี้ใช้ไม่ได้แล้ว เลือกบัญชีอื่น'],
  theyReceive: ['{name} Receives', '{name} ได้รับ'],
  sentTo: ['To {name} · {account}', 'โอนให้ {name} · {account}'], receivedFrom: ['From {name}', 'รับโอนจาก {name}'],
  detailSent: ['Transfer to {name} · {account}', 'โอนให้ {name} · {account}'], receivedTitle: ['Transfer from {name}', 'รับโอนจาก {name}'],
  yourAccount: ['Your Account', 'บัญชีของคุณ'], close: ['Close', 'ปิด'],
  receivedReason: ['{name} recorded this transfer. Only {name} can change or delete it.', '{name} เป็นผู้บันทึกการโอนนี้ มีเพียง {name} ที่แก้ไขหรือลบได้'],
  changesShared: ['Changes apply to {name} too.', 'การแก้ไขมีผลกับ {name} ด้วย'],
  deleteShared: ['This also deletes the transfer for {name}.', 'การโอนนี้จะถูกลบออกจากรายการของ {name} ด้วย'], deleteBoth: ['Delete for Both', 'ลบให้ทั้งสองคน'], deletedBoth: ['Transfer deleted for you and {name}', 'ลบการโอนให้คุณและ {name} แล้ว'],
  // Managing another person's accounts (super user only)
  managePerson: ['Manage {name}’s Accounts', 'จัดการบัญชีของ {name}'], theirAccounts: ['{name}’s Accounts', 'บัญชีของ {name}'],
  manageNote: ['Changes apply to {name} at once. Balances are not shown here.', 'การแก้ไขมีผลกับ {name} ทันที ยอดคงเหลือไม่แสดงที่นี่'],
  addAccountFor: ['Add Account for {name}', 'เพิ่มบัญชีให้ {name}'], archiveTheirs: ['Archive {name}’s account “{account}”?', 'เก็บบัญชี “{account}” ของ {name} ถาวรใช่ไหม'],
  manageEnded: ['You can no longer manage {name}’s accounts.', 'คุณจัดการบัญชีของ {name} ไม่ได้แล้ว'],
  // Overview until B4
  overview: ['Tap + to add what you spend. Net worth and monthly spending will appear here.', 'แตะ + เพื่อเพิ่มรายจ่าย มูลค่าทรัพย์สินสุทธิและรายจ่ายรายเดือนจะแสดงที่นี่'],
  // Categories: one shared list, changed by both people
  categoriesShared: ['Shared list. Changes apply to everyone.', 'รายการนี้ใช้ร่วมกัน การแก้ไขมีผลกับทุกคน'],
  // Viewing another person (super user only). The language is the viewer's.
  viewGroup: ['Other People', 'ข้อมูลของผู้อื่น'], viewPerson: ['View {name}’s Accounts', 'ดูบัญชีของ {name}'], viewNote: ['You can look, but not change anything.', 'ดูได้อย่างเดียว แก้ไขไม่ได้'],
  viewing: ['Viewing {name}', 'กำลังดูของ {name}'], readOnly: ['Read only', 'ดูได้อย่างเดียว'], viewingSpoken: ['Viewing {name}, read only', 'กำลังดูของ {name} ดูได้อย่างเดียว'],
  exit: ['Exit', 'ออก'], exitSpoken: ['Exit {name}’s accounts', 'ออกจากบัญชีของ {name}'],
  accounts: ['Accounts', 'บัญชี'], transactions: ['Transactions', 'รายการ'], viewSwitch: ['Screen', 'หน้าจอ'],
  viewNoAccounts: ['{name} has no accounts yet.', '{name} ยังไม่มีบัญชี'], viewNoTransactions: ['{name} has no transactions yet.', '{name} ยังไม่มีรายการ'],
  viewFailed: ['Unable to load {name}’s accounts.', 'โหลดบัญชีของ {name} ไม่ได้'],
  viewEnded: ['You can no longer view {name}’s accounts.', 'คุณดูบัญชีของ {name} ไม่ได้แล้ว'],
  // In the Settings of the person who can be viewed, one row for each viewer
  viewedBy: ['{name} can view your transactions and balances, and manage your account list. Only you can change your transactions.', '{name} ดูรายการและยอดของคุณ และจัดการรายชื่อบัญชีของคุณได้ มีเพียงคุณที่แก้ไขรายการของคุณได้'],
  // Added while building
  choose: ['Choose', 'เลือก'], unclear: ['This amount is unclear. Type it again.', 'จำนวนเงินไม่ชัดเจน พิมพ์ใหม่อีกครั้ง'],
  balancesOutdated: ['Balances could not be updated.', 'อัปเดตยอดคงเหลือไม่ได้'], cancel: ['Cancel', 'ยกเลิก'], archive: ['Archive', 'เก็บถาวร'],

  // ---------- Exchange rates and estimates ----------
  // A rate, seen and spoken
  rateText: ['{foreign} = {baht}', '{foreign} = {baht}'], rateSpoken: ['{foreign} equals {baht}', '{foreign} เท่ากับ {baht}'],

  // Exchange Rates (from Settings)
  rates: ['Exchange Rates', 'อัตราแลกเปลี่ยน'],
  ratesShared: ['Shared list. Changes apply to everyone. Saved transactions stay as they are.', 'รายการนี้ใช้ร่วมกัน การแก้ไขมีผลกับทุกคน รายการที่บันทึกแล้วไม่เปลี่ยน'],
  noRates: ['No Rates', 'ยังไม่มีอัตรา'], noRatesNote: ['Add a rate to estimate amounts and see balances in baht.', 'เพิ่มอัตราเพื่อประมาณจำนวนเงินและดูยอดเป็นบาท'],
  ratesFailed: ['Unable to load rates.', 'โหลดอัตราไม่ได้'],
  showAllRates: ['Show All {count}', 'แสดงทั้งหมด {count}'], showAllSpoken: ['Show all {count} rates for {currency}', 'แสดงอัตราของ {currency} ทั้งหมด {count} รายการ'],
  dateOld: ['{date} · {days} days old', '{date} · {days} วันก่อน'], // only on the newest rate of a currency, and only when it is old

  // Add and edit a rate. {code} is the currency code.
  addRate: ['Add Rate', 'เพิ่มอัตรา'], editRate: ['Edit Rate', 'แก้ไขอัตรา'],
  rateCurrency: ['Currency', 'สกุลเงิน'], rateForeign: ['Amount in {code}', 'จำนวน {code}'], rateBaht: ['Equals in Baht', 'เท่ากับเงินบาท'], // date: the existing `date`
  rateWhole: ['Whole baht only. For an exact rate, use a larger amount in {code}.', 'ใส่เป็นบาทเต็มเท่านั้น หากต้องการอัตราที่ละเอียดขึ้น ให้เพิ่มจำนวน {code}'], // only after a decimal was typed or pasted
  rateFixed: ['To change the currency or date, delete this rate and add another.', 'หากต้องการเปลี่ยนสกุลเงินหรือวันที่ ให้ลบอัตรานี้แล้วเพิ่มใหม่'],
  rateReplaces: ['Saving replaces {rate}, already saved for {date}.', 'เมื่อบันทึกจะแทนที่ {rate} ที่มีอยู่แล้วของวันที่ {date}'],
  rateOdd: ['Very different from {rate} on {date}. Check both amounts.', 'ต่างจาก {rate} วันที่ {date} มาก โปรดตรวจสอบทั้งสองจำนวน'],
  rateTaken: ['Someone just saved a rate for this day.', 'มีคนเพิ่งบันทึกอัตราของวันนี้'], // then rateReplaces
  deleteRate: ['Delete Rate', 'ลบอัตรา'], rateDeleted: ['Rate deleted', 'ลบอัตราแล้ว'], rateRestored: ['Rate restored', 'กู้คืนอัตราแล้ว'],
  rateSaved: ['Saved {rate}', 'บันทึก {rate} แล้ว'],

  // After any change whose amount has satang, or rounds to 0 THB: no amount is named
  savedPlain: ['Saved', 'บันทึกแล้ว'],

  // Inside the add and edit sheet, and on a foreign account
  addRateToday: ['Add Today’s Rate', 'เพิ่มอัตราวันนี้'], addRateFor: ['Add Rate for {date}', 'เพิ่มอัตราวันที่ {date}'],
  rateEquals: ['{foreign} Equals', '{foreign} เท่ากับ'], // label of the one field, "1,000 JPY Equals"
  saveRate: ['Save Rate', 'บันทึกอัตรา'], rateForAll: ['Saved to the shared list at once.', 'บันทึกในรายการที่ใช้ร่วมกันทันที'],
  estimateRate: ['Estimated with {rate} from {date}. Correct it when the bank shows the real amount.', 'ประมาณจาก {rate} วันที่ {date} แก้ไขได้เมื่อธนาคารแสดงยอดจริง'],
  estimateSaved: ['This amount is an estimate. Correct it when the bank shows the real amount.', 'จำนวนนี้เป็นยอดประมาณ แก้ไขได้เมื่อธนาคารแสดงยอดจริง'], // a saved estimate that is opened again
  estimateOld: ['Old rate: {rate} from {date}, {days} days earlier.', 'อัตราเก่า: {rate} วันที่ {date} ก่อนหน้า {days} วัน'],
  estimateOldOwn: ['Old amount: from your {currency} entry on {date}, {days} days earlier.', 'ยอดเก่า: จากรายการ {currency} วันที่ {date} ก่อนหน้า {days} วัน'], // the prefill came from the person’s own last exchange
  estimateTwo: ['Estimated with {rate} from {date} and {rate2} from {date2}.', 'ประมาณจาก {rate} วันที่ {date} และ {rate2} วันที่ {date2}'], // neither currency is baht
  noRate: ['No rate for {currency} yet. Enter the amount your bank shows, or add a rate.', 'ยังไม่มีอัตราของ {currency} กรอกยอดที่ธนาคารแสดง หรือเพิ่มอัตรา'], // replaces firstTime
  bahtRate: ['In baht with {rate} from {date}. Used only for totals in baht.', 'คิดเป็นบาทจาก {rate} วันที่ {date} ใช้สำหรับยอดรวมเป็นบาทเท่านั้น'], // replaces bahtNote when a rate filled it

  // A foreign account's value in baht
  aboutBaht: ['About {amount}', 'ประมาณ {amount}'], valueRate: ['With {rate} from {date}', 'จาก {rate} วันที่ {date}'],
  valueRateOld: ['With an old rate: {rate} from {date}, {days} days ago', 'จากอัตราเก่า: {rate} วันที่ {date} เมื่อ {days} วันก่อน'],
  valueDate: ['With the rate from {date}', 'จากอัตราวันที่ {date}'], // while the list of rates is not loaded
  valueNone: ['No rate for {currency}, so no value in baht.', 'ไม่มีอัตราของ {currency} จึงไม่มีมูลค่าเป็นบาท'],

  // Estimates to confirm. `estimates` exists: it is the title too.
  toConfirm: ['Estimates to Confirm', 'ยอดประมาณที่รอยืนยัน'], toConfirmSpoken: ['Estimates to confirm, {count}', 'ยอดประมาณที่รอยืนยัน {count} รายการ'],
  estimatesNote: ['Compare with your statement. Tap a row to enter the real amount.', 'เทียบกับใบแจ้งยอด แตะรายการเพื่อกรอกยอดจริง'],
  confirm: ['Confirm', 'ยืนยัน'], confirmSpoken: ['Confirm {title}, {amount}', 'ยืนยัน {title} {amount}'],
  confirmed: ['Confirmed', 'ยืนยันแล้ว'], undoSpoken: ['Undo confirming {title}', 'เลิกทำการยืนยัน {title}'], // the button shows the existing Undo
  confirmedLeft: ['Confirmed. {count} left.', 'ยืนยันแล้ว เหลือ {count} รายการ'], allConfirmed: ['All amounts are confirmed.', 'ยืนยันครบทุกรายการแล้ว'],
  noEstimates: ['No Estimates', 'ไม่มียอดประมาณ'], noEstimatesNote: ['Amounts worked out with a rate appear here until you confirm them.', 'จำนวนเงินที่คิดจากอัตราจะอยู่ที่นี่จนกว่าคุณจะยืนยัน'],
  // In the read-only sheet of a received transfer, after receivedReason, while it is an estimate
  receivedEstimate: ['The amount is an estimate until {name} confirms it.', 'จำนวนเงินเป็นยอดประมาณจนกว่า {name} จะยืนยัน'],
} satisfies Record<string, Label>;

export type Word = keyof typeof words;
export type Say = (word: Word, values?: Record<string, string>) => string;
/** Gives the wording in the person's language. */
export function useSay(): Say {
  const {t} = useLanguage();
  return (word, values = {}) => t(...words[word] as Label).replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);
}
/** The same where a part is more than plain text, such as a rate that is spoken in other words than it is written. */
export function useSayParts(): (word: Word, values: Record<string, ReactNode>) => ReactNode {
  const {t} = useLanguage();
  return (word, values) => t(...words[word] as Label).split(/\{(\w+)\}/g).map((part, index) => createElement(Fragment, {key: String(index)}, index % 2 ? values[part] : part));
}
