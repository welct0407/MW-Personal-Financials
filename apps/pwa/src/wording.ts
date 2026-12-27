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

  // ---------- Overview ----------
  // {month} is "December 2026", and "Dec 2026" or "Nov" where there is little room.
  netWorth: ['Net Worth', 'มูลค่าทรัพย์สินสุทธิ'],
  netWorthNote: ['Accounts minus debts.', 'ยอดในบัญชีหักหนี้สิน'],
  netWorthRate: ['Accounts minus debts. Oldest rate: {date}.', 'ยอดในบัญชีหักหนี้สิน อัตราเก่าสุด: {date}'],
  netWorthOld: ['Accounts minus debts. Oldest rate: {date}, {days} days ago.', 'ยอดในบัญชีหักหนี้สิน อัตราเก่าสุด: {date} เมื่อ {days} วันก่อน'], // older than 7 days, class "old"
  notIncluded: ['Not included: {accounts}.', 'ไม่ได้รวม {accounts}'], notIncludedMore: ['Not included: {accounts} and {count} more.', 'ไม่ได้รวม {accounts} และอีก {count} บัญชี'], // names joined with a comma, two at most, class "old"
  addRateOf: ['Add {currency} Rate', 'เพิ่มอัตรา {currency}'],
  netWorthNone: ['No account has a rate yet.', 'ยังไม่มีบัญชีที่มีอัตรา'], // every account is in another currency without a rate
  netWorthTooLarge: ['Too large to show.', 'จำนวนมากเกินกว่าจะแสดง'],
  watch: ['Over or Close to Budget', 'เกินหรือใกล้เต็มงบ'], // only when there are any
  watchMore: ['Show All in Budgets', 'ดูทั้งหมดในงบประมาณ'], // more than three
  startAccount: ['Add an account to start.', 'เพิ่มบัญชีเพื่อเริ่มต้น'], // no account at all, above the existing addAccount button
  overviewFailed: ['Unable to load net worth.', 'โหลดมูลค่าสุทธิไม่ได้'],

  // ---------- A month, on Overview and Budgets ----------
  left: ['Left', 'คงเหลือ'], over: ['Over', 'เกินงบ'], spentWord: ['Spent', 'ใช้ไป'], // small words beside or below an amount
  ofBudget: ['{spent} of {budget} spent', 'ใช้ไป {spent} จาก {budget}'],
  outside: ['{amount} more without a budget', 'และอีก {amount} ที่ไม่มีงบ'],
  outsideMinus: ['Without a budget: {amount}', 'ไม่มีงบ: {amount}'], // refunds are more than spending there
  withEstimates: ['Includes {count} estimates', 'รวมยอดประมาณ {count} รายการ'], withEstimate: ['Includes 1 estimate', 'รวมยอดประมาณ 1 รายการ'], // on Budgets only
  noBudgetYet: ['No budget for this month', 'เดือนนี้ไม่มีงบ'],
  monthOpen: ['Budgets for {month}', 'งบประมาณเดือน {month}'], // spoken name of the card that leads to Budgets, before its figures

  // ---------- Budgets ----------
  previousMonth: ['Previous Month', 'เดือนก่อน'], nextMonth: ['Next Month', 'เดือนถัดไป'], chooseMonth: ['Month', 'เดือน'],
  budgeted: ['With a Budget', 'มีงบ'], unbudgeted: ['Without a Budget', 'ไม่มีงบ'],
  spentOf: ['{spent} of {budget}', '{spent} จาก {budget}'], // under the name of a category
  budgetSpoken: ['{spent} of {budget} spent, {left} left', 'ใช้ไป {spent} จาก {budget} คงเหลือ {left}'],
  budgetSpokenOver: ['{spent} of {budget} spent, {over} over budget', 'ใช้ไป {spent} จาก {budget} เกินงบ {over}'],
  archivedTag: ['Archived', 'เก็บถาวร'],
  setBudgets: ['Set Budgets', 'ตั้งงบประมาณ'], editBudgets: ['Edit Budgets', 'แก้ไขงบประมาณ'],
  noBudgets: ['No Budgets', 'ยังไม่มีงบประมาณ'], noBudgetsNote: ['Set what you want to spend each month in the categories you choose.', 'ตั้งจำนวนที่อยากใช้ต่อเดือนในหมวดหมู่ที่คุณเลือก'],
  nothingSpent: ['Nothing spent in {month}.', 'ไม่มีรายจ่ายในเดือน {month}'],
  budgetsFailed: ['Unable to load budgets.', 'โหลดงบประมาณไม่ได้'],

  // Sheet for several categories
  appliesFrom: ['Applies from {month} until you change it. Earlier months stay the same.', 'มีผลตั้งแต่ {month} จนกว่าจะเปลี่ยน เดือนก่อนหน้าไม่เปลี่ยน'],
  leaveEmpty: ['Leave empty for no budget.', 'เว้นว่างไว้ถ้าไม่ต้องการตั้งงบ'],
  spentIn: ['{month}: {amount}', '{month}: {amount}'], // help under each name: what the month before had. {month} is short here, "Nov"
  budgetTotal: ['Total per Month', 'รวมต่อเดือน'],
  budgetWhole: ['Whole baht only.', 'ใส่เป็นบาทเต็มเท่านั้น'], budgetZero: ['Enter 1 THB or more, or leave empty.', 'ใส่ 1 THB ขึ้นไป หรือเว้นว่าง'],
  partlySaved: ['Some budgets were saved. Check the ones marked.', 'บันทึกบางหมวดหมู่แล้ว ตรวจสอบหมวดหมู่ที่ทำเครื่องหมายไว้'],
  budgetsSaved: ['Budgets saved from {month}', 'บันทึกงบตั้งแต่ {month} แล้ว'],

  // One category in one month
  budget: ['Budget', 'งบประมาณ'], perMonth: ['Budget per Month', 'งบต่อเดือน'],
  budgetSince: ['{amount} since {month}', '{amount} ตั้งแต่ {month}'], budgetChanges: ['Changes in {month}', 'เปลี่ยนในเดือน {month}'], // under it, when `until` is set
  laterStays: ['The change already set for {month} stays.', 'การเปลี่ยนแปลงที่ตั้งไว้สำหรับ {month} ยังคงอยู่'],
  setBudget: ['Set Budget', 'ตั้งงบ'], editBudget: ['Edit Budget', 'แก้ไขงบ'],
  endBudget: ['End Budget from {month}', 'สิ้นสุดงบตั้งแต่ {month}'], budgetEnded: ['Budget ended from {month}', 'สิ้นสุดงบตั้งแต่ {month} แล้ว'], budgetRestored: ['Budget restored', 'กู้คืนงบแล้ว'],
  refundsMore: ['Refunds were {amount} more than spending.', 'เงินคืนมากกว่ารายจ่าย {amount}'],
  noneInMonth: ['No transactions in this category in {month}.', 'ไม่มีรายการในหมวดหมู่นี้ในเดือน {month}'],

  // ---------- Category icon ----------
  icon: ['Icon', 'ไอคอน'], noIcon: ['Not Chosen', 'ยังไม่ได้เลือก'],

  // ---------- Viewing another person ----------
  overviewTab: ['Overview', 'ภาพรวม'],
  viewNoBudgets: ['{name} has no budgets for this month.', 'เดือนนี้ {name} ไม่มีงบประมาณ'],

  // ---------- Without a connection ----------
  offline: ['Offline', 'ออฟไลน์'], // the pill in the top bar, on every screen
  offlineSpoken: ['Offline. You can still add expenses.', 'ออฟไลน์ ยังเพิ่มรายจ่ายได้'], // announced once when it appears; also the pill's spoken text
  onlineSpoken: ['Online again', 'กลับมาออนไลน์แล้ว'], // announced only, nothing to see. Not when `sentOne` or `sentMany` follows.
  offlineTitle: ['You’re Offline', 'คุณออฟไลน์อยู่'], // one card for each tab that has nothing to show
  offlineOverview: ['Net worth and budgets appear when you are online. You can add expenses now.', 'มูลค่าสุทธิและงบประมาณจะแสดงเมื่อออนไลน์ ตอนนี้เพิ่มรายจ่ายได้'],
  offlineTransactions: ['Earlier transactions appear when you are online. You can add expenses now.', 'รายการก่อนหน้าจะแสดงเมื่อออนไลน์ ตอนนี้เพิ่มรายจ่ายได้'],
  offlineBudgets: ['Budgets appear when you are online.', 'งบประมาณจะแสดงเมื่อออนไลน์'],
  offlineAccounts: ['Accounts and balances appear when you are online.', 'บัญชีและยอดคงเหลือจะแสดงเมื่อออนไลน์'],
  offlineHere: ['This appears when you are online.', 'ส่วนนี้จะแสดงเมื่อออนไลน์'], // any other part that cannot load: another month, Show More, Categories, Rates
  offlineSettings: ['Settings can be changed when you are online.', 'เปลี่ยนการตั้งค่าได้เมื่อออนไลน์'],
  figuresFrom: ['Figures from {time}.', 'ตัวเลขเมื่อ {time}'], // the connection dropped with figures on screen. {time} "14:32", or "24 Dec, 14:32" when not today
  noAccountOffline: ['Add an account first. That needs a connection.', 'เพิ่มบัญชีก่อน ต้องเชื่อมต่ออินเทอร์เน็ต'],
  firstTitle: ['Connect to Get Started', 'เชื่อมต่อเพื่อเริ่มใช้งาน'], // new device or signed out
  firstText: ['Sign in once with a connection. After that you can add expenses offline.', 'ลงชื่อเข้าใช้ครั้งแรกขณะมีอินเทอร์เน็ต หลังจากนั้นเพิ่มรายจ่ายแบบออฟไลน์ได้'],
  firstLoad: ['Open the app once with a connection. After that you can add expenses offline.', 'เปิดแอปครั้งแรกขณะมีอินเทอร์เน็ต หลังจากนั้นเพิ่มรายจ่ายแบบออฟไลน์ได้'], // signed in, but nothing is stored here

  // ---------- Adding an expense ----------
  savesHere: ['Offline: saved on this device, sent when you are online.', 'ออฟไลน์: บันทึกไว้ในอุปกรณ์นี้ และส่งเมื่อออนไลน์'], // under the wide Save button, before saving
  savedHere: ['{amount} saved on this device. Waiting to send.', 'บันทึก {amount} ไว้ในอุปกรณ์นี้แล้ว รอส่ง'],
  savedHerePlain: ['Saved on this device. Waiting to send.', 'บันทึกไว้ในอุปกรณ์นี้แล้ว รอส่ง'], // where `savedPlain` is used today
  noRateOffline: ['No rate for {currency} on this device. Enter your best guess.', 'ไม่มีอัตราของ {currency} ในอุปกรณ์นี้ กรอกยอดโดยประมาณ'],
  notStored: ['Could not save on this device. Keep this open and save again when you are online.', 'บันทึกในอุปกรณ์นี้ไม่ได้ เปิดหน้านี้ไว้ แล้วบันทึกอีกครั้งเมื่อออนไลน์'],
  formOffline: ['You’re offline. Keep this open and save when you are online.', 'คุณออฟไลน์อยู่ เปิดหน้านี้ไว้ แล้วบันทึกเมื่อออนไลน์'], // every other form

  // ---------- Waiting expenses ----------
  waiting: ['Waiting to Send', 'รอส่ง'], // group on Transactions, row on Overview
  waitingSpoken: ['Waiting to send, {count}', 'รอส่ง {count} รายการ'],
  waitingNote: ['Not in your figures yet. Sent while the app is open and online.', 'ยังไม่รวมในตัวเลข ส่งเมื่อเปิดแอปและออนไลน์'],
  notCountedOne: ['1 expense waiting to send is not included.', 'ยังไม่รวมรายจ่ายที่รอส่ง 1 รายการ'],
  notCounted: ['{count} expenses waiting to send are not included.', 'ยังไม่รวมรายจ่ายที่รอส่ง {count} รายการ'], // Overview, Budgets, Accounts, one account
  sending: ['Sending', 'กำลังส่ง'], // small word at the right of a row
  noReplyYet: ['Checking if this was sent. It cannot be changed yet.', 'กำลังตรวจสอบว่าส่งแล้วหรือยัง ยังแก้ไขไม่ได้'],
  sendNow: ['Send Now', 'ส่งเลย'],
  sentOne: ['1 expense sent', 'ส่งรายจ่าย 1 รายการแล้ว'], sentMany: ['{count} expenses sent', 'ส่งรายจ่าย {count} รายการแล้ว'],
  deleteExpense: ['Delete Expense', 'ลบรายจ่าย'], waitingDeleted: ['Expense deleted', 'ลบรายจ่ายแล้ว'], waitingRestored: ['Expense restored', 'กู้คืนรายจ่ายแล้ว'],
  alreadySent: ['Already sent. Open it in Transactions to change it.', 'ส่งแล้ว เปิดในหน้ารายการเพื่อแก้ไข'], // it was sent while its sheet was open

  noReplyKept: ['No reply yet. {amount} is kept on this device.', 'ยังไม่ได้รับการตอบกลับ เก็บ {amount} ไว้ในอุปกรณ์นี้แล้ว'], // saved online, but no answer came
  waitingNewer: ['Update the app to see expenses waiting on this device.', 'อัปเดตแอปเพื่อดูรายจ่ายที่รออยู่ในอุปกรณ์นี้'], // storage written by a newer version

  // ---------- Not accepted ----------
  refusedOne: ['1 expense was not accepted', 'มีรายจ่าย 1 รายการที่ส่งไม่ผ่าน'], refusedMany: ['{count} expenses were not accepted', 'มีรายจ่าย {count} รายการที่ส่งไม่ผ่าน'],
  check: ['Check', 'ตรวจสอบ'], // button beside it, leads to Transactions
  refusedDate: ['Not accepted: check the date.', 'ส่งไม่ผ่าน: ตรวจสอบวันที่'],
  refusedOther: ['Not accepted. Check the details and save again, or delete it.', 'ส่งไม่ผ่าน ตรวจสอบรายละเอียดแล้วบันทึกอีกครั้ง หรือลบ'],

  // ---------- Signing out, sign-in ended, access withdrawn, new version ----------
  leaveOne: ['1 expense is waiting on this device. Signing out deletes it.', 'มีรายจ่าย 1 รายการรออยู่ในอุปกรณ์นี้ หากออกจากระบบ รายการนี้จะถูกลบ'],
  leaveMany: ['{count} expenses are waiting on this device. Signing out deletes them.', 'มีรายจ่าย {count} รายการรออยู่ในอุปกรณ์นี้ หากออกจากระบบ รายการเหล่านี้จะถูกลบ'],
  leaveOffline: ['Signing in again needs a connection.', 'การลงชื่อเข้าใช้อีกครั้งต้องใช้อินเทอร์เน็ต'], // second sentence of the question while offline, also with nothing waiting
  deleteAndLeave: ['Delete and Sign Out', 'ลบและออกจากระบบ'],
  endedWaiting: ['Your sign-in has ended. Expenses waiting on this device are kept. Sign in again to send them.', 'การลงชื่อเข้าใช้สิ้นสุดแล้ว รายจ่ายที่รอส่งยังอยู่ในอุปกรณ์นี้ ลงชื่อเข้าใช้อีกครั้งเพื่อส่ง'],
  noAccessOne: ['1 expense is waiting on this device. It stays here until you sign out.', 'มีรายจ่าย 1 รายการรออยู่ในอุปกรณ์นี้ และจะอยู่จนกว่าจะออกจากระบบ'],
  noAccessMany: ['{count} expenses are waiting on this device. They stay here until you sign out.', 'มีรายจ่าย {count} รายการรออยู่ในอุปกรณ์นี้ และจะอยู่จนกว่าจะออกจากระบบ'],
  updateKeeps: ['Expenses waiting to send are kept.', 'รายจ่ายที่รอส่งจะยังอยู่'], // under "A new version is ready.", only when some are waiting
  // Signing out stops when the device does not let go of them.
  notRemoved: ['Could not delete the expenses on this device. You are still signed in. Try again.', 'ลบรายจ่ายในอุปกรณ์นี้ไม่ได้ คุณยังลงชื่อเข้าใช้อยู่ ลองอีกครั้ง'],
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
