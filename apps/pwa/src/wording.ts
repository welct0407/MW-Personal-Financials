import {type Label, useLanguage} from './language.tsx';

/* What the screens for accounts and transactions say, English then Thai. {x} is filled in. Amounts read "250.00 THB";
   screen readers hear the name of the currency. */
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
} satisfies Record<string, Label>;

export type Word = keyof typeof words;
export type Say = (word: Word, values?: Record<string, string>) => string;
/** Gives the wording in the person's language. */
export function useSay(): Say {
  const {t} = useLanguage();
  return (word, values = {}) => t(...words[word] as Label).replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);
}
