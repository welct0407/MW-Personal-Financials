import {createElement, Fragment, type ReactNode} from 'react';
import {type Label, type Language, useLanguage} from './language.tsx';

/* What the screens for accounts and transactions say, English then Thai. {x} is filled in. Amounts read "250 THB" or
   "12.50 USD"; screen readers hear the name of the currency. {rate} is always two amounts, "1,000 JPY = 235 THB". */
export const words = {
  // Add and edit sheet
  addExpense: ['Add Expense', 'เพิ่มรายจ่าย'], addIncome: ['Add Income', 'เพิ่มรายรับ'],
  editExpense: ['Edit Expense', 'แก้ไขรายจ่าย'], editRefund: ['Edit Refund', 'แก้ไขเงินคืน'], editIncome: ['Edit Income', 'แก้ไขรายรับ'],
  editTransfer: ['Edit Transfer', 'แก้ไขการโอน'], editOpening: ['Edit Opening Balance', 'แก้ไขยอดเริ่มต้น'], editCorrection: ['Edit Correction', 'แก้ไขการปรับยอด'],
  expense: ['Expense', 'รายจ่าย'], income: ['Income', 'รายรับ'], transfer: ['Transfer', 'โอน'],
  amount: ['Amount', 'จำนวนเงิน'], currency: ['Currency of This Amount', 'สกุลเงินของจำนวนนี้'],
  category: ['Category', 'หมวดหมู่'], more: ['More', 'เพิ่มเติม'], account: ['Account', 'บัญชี'], date: ['Date', 'วันที่'], note: ['Note', 'บันทึกช่วยจำ'],
  saveAmount: ['Save {amount}', 'บันทึก {amount}'], saveRefund: ['Save Refund {amount}', 'บันทึกเงินคืน {amount}'],
  from: ['From', 'จาก'], amountSent: ['Amount Sent', 'จำนวนที่โอนออก'], amountReceived: ['Amount Received', 'จำนวนที่ได้รับ'],
  noAccounts: ['Add an account first.', 'เพิ่มบัญชีก่อน'], oneAccount: ['A transfer needs two accounts.', 'การโอนต้องมีสองบัญชี'],
  tooBig: ['The amount is too large.', 'จำนวนเงินมากเกินไป'], future: ['Choose today or an earlier date.', 'เลือกวันนี้หรือวันก่อนหน้า'],
  // Another currency
  charged: ['Charged to {account}', 'ตัดจาก {account}'], paidInto: ['Paid Into {account}', 'เข้า {account}'], // paidInto: income and refund
  firstTime: ['First time with {currency}. Enter the amount your bank shows.', 'ใช้ {currency} เป็นครั้งแรก กรอกยอดที่ธนาคารแสดง'],
  bahtValue: ['Value in Baht', 'มูลค่าเป็นบาท'], bahtNote: ['Used only for totals in baht.', 'ใช้สำหรับยอดรวมเป็นบาทเท่านั้น'],
  // Transactions
  // The row for a period under Show, and its window. {from} and {to} are days.
  dates: ['Dates', 'ช่วงวันที่'], allDates: ['All Dates', 'ทุกช่วงเวลา'], datesSpoken: ['{from} to {to}', '{from} ถึง {to}'], firstDay: ['From', 'ตั้งแต่'], lastDay: ['To', 'ถึง'], anyDay: ['Any', 'ไม่จำกัด'], doneDates: ['Done', 'เสร็จ'],
  dayStart: ['{day}, start', '{day} วันแรก'], dayEnd: ['{day}, end', '{day} วันสุดท้าย'], dayOnly: ['{day}, start and end', '{day} วันแรกและวันสุดท้าย'], dayInside: ['{day}, in range', '{day} อยู่ในช่วง'],
  show: ['Show', 'แสดง'], allAccounts: ['All Accounts', 'ทุกบัญชี'], deletedItems: ['Deleted', 'รายการที่ลบ'],
  today: ['Today', 'วันนี้'], yesterday: ['Yesterday', 'เมื่อวาน'],
  refundTag: ['Refund', 'เงินคืน'], opening: ['Opening Balance', 'ยอดเริ่มต้น'], correction: ['Balance Correction', 'ปรับยอด'],
  transferNames: ['{from} → {to}', '{from} → {to}'], transferSpoken: ['Transfer from {from} to {to}', 'โอนจาก {from} ไปยัง {to}'],
  transferTo: ['Transfer to {account}', 'โอนไปยัง {account}'], transferFrom: ['Transfer from {account}', 'โอนจาก {account}'],
  // The search above the list. How many were found is only spoken, once the typing stops.
  search: ['Search', 'ค้นหา'], searchHint: ['Merchant, note or amount', 'ร้านค้า บันทึกช่วยจำ หรือจำนวนเงิน'], clearSearch: ['Clear Search', 'ล้างคำค้นหา'], noResults: ['No Results', 'ไม่พบรายการ'],
  foundOne: ['1 result', 'พบ 1 รายการ'], found: ['{count} results', 'พบ {count} รายการ'], foundMore: ['More than {count} results', 'พบมากกว่า {count} รายการ'],
  showMore: ['Show More', 'แสดงเพิ่มเติม'], loading: ['Loading', 'กำลังโหลด'],
  none: ['No Transactions', 'ยังไม่มีรายการ'], noneHere: ['Nothing to Show', 'ไม่มีรายการที่จะแสดง'],
  loadFailed: ['Unable to load transactions.', 'โหลดรายการไม่ได้'],
  // Spoken before the amount, visually hidden
  spokenOut: ['Out', 'เงินออก'], spokenIn: ['In', 'เงินเข้า'], spokenMinus: ['minus', 'ติดลบ'],
  // After a change
  saved: ['Saved {amount}', 'บันทึก {amount} แล้ว'], savedNotListed: ['{saved}. Not in the list shown.', '{saved} ไม่อยู่ในรายการที่แสดง'], deleteTransaction: ['Delete Transaction', 'ลบรายการ'],
  // Asked before anything is deleted. A shared transfer has `deleteShared` instead.
  askExpense: ['Delete this expense?', 'ลบรายจ่ายนี้ใช่ไหม'], askIncome: ['Delete this income?', 'ลบรายรับนี้ใช่ไหม'], askRefund: ['Delete this refund?', 'ลบรายการคืนเงินนี้ใช่ไหม'], askTransfer: ['Delete this transfer?', 'ลบการโอนนี้ใช่ไหม'],
  askOpening: ['Delete this opening balance?', 'ลบยอดเริ่มต้นนี้ใช่ไหม'], askCorrection: ['Delete this correction?', 'ลบการปรับยอดนี้ใช่ไหม'], delete: ['Delete', 'ลบ'],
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
  choosePicture: ['Choose Picture', 'เลือกรูปภาพ'], removePicture: ['Remove Picture', 'ลบรูปภาพ'], pictureFailed: ['This picture can’t be used. Choose another.', 'ใช้รูปภาพนี้ไม่ได้ เลือกรูปอื่น'],
  pictureChosen: ['Picture chosen', 'เลือกรูปภาพแล้ว'], pictureRemoved: ['Picture removed', 'ลบรูปภาพแล้ว'], // only spoken
  currencyFixed: ['Currency can’t be changed.', 'เปลี่ยนสกุลเงินไม่ได้'],
  archiveWithBalance: ['{account} still has {amount}.', '{account} ยังมียอด {amount}'], archiveWithDebt: ['{account} still owes {amount}.', '{account} ยังมียอดหนี้ {amount}'],
  // Transfer to another person: recorded for both, changed by the sender only
  transferToWho: ['Transfer To', 'โอนให้'], you: ['You', 'ตัวเอง'], toAccount: ['To Account', 'เข้าบัญชี'],
  transferShared: ['The transfer shows {name} its amount, date and note, but not the account it comes from. It changes {name}’s balance too.', 'การโอนนี้แสดงจำนวนเงิน วันที่ และบันทึกช่วยจำให้ {name} เห็น แต่ไม่แสดงบัญชีต้นทาง ยอดของ {name} จะเปลี่ยนด้วย'],
  theirAccountsFailed: ['Unable to load {name}’s accounts.', 'โหลดบัญชีของ {name} ไม่ได้'], theirAccountsNone: ['{name} has no accounts yet.', '{name} ยังไม่มีบัญชี'],
  theirAccountGone: ['This account is no longer available. Choose another.', 'บัญชีนี้ใช้ไม่ได้แล้ว เลือกบัญชีอื่น'],
  theyReceive: ['{name} Receives', '{name} ได้รับ'],
  sentTo: ['To {name} · {account}', 'โอนให้ {name} · {account}'], receivedFrom: ['From {name}', 'รับโอนจาก {name}'],
  detailSent: ['Transfer to {name} · {account}', 'โอนให้ {name} · {account}'], receivedTitle: ['Transfer from {name}', 'รับโอนจาก {name}'],
  yourAccount: ['Your Account', 'บัญชีของคุณ'], close: ['Close', 'ปิด'],
  receivedReason: ['This transfer is in {name}’s records. It cannot be changed here.', 'การโอนนี้อยู่ในรายการของ {name} แก้ไขที่นี่ไม่ได้'],
  changesShared: ['Changes apply to {name} too.', 'การแก้ไขมีผลกับ {name} ด้วย'],
  deleteShared: ['This also deletes the transfer for {name}.', 'การโอนนี้จะถูกลบออกจากรายการของ {name} ด้วย'], deleteBoth: ['Delete for Both', 'ลบให้ทั้งสองคน'], deletedBoth: ['Transfer deleted for you and {name}', 'ลบการโอนให้คุณและ {name} แล้ว'],
  // Categories: one shared list, changed by both people
  sharedOnly: ['Shared list.', 'รายการนี้ใช้ร่วมกัน'], // in place of the next one, and of `ratesShared`, where nothing can be changed
  categoriesShared: ['Shared list. Changes apply to everyone.', 'รายการนี้ใช้ร่วมกัน การแก้ไขมีผลกับทุกคน'],
  // Viewing another person (super user only). The language is the viewer's.
  viewGroup: ['Other People', 'ข้อมูลของผู้อื่น'],
  viewing: ['Viewing {name}', 'กำลังดูของ {name}'], readOnly: ['Read only', 'ดูได้อย่างเดียว'], viewingSpoken: ['Viewing {name}, read only', 'กำลังดูของ {name} ดูได้อย่างเดียว'],
  exit: ['Exit', 'ออก'],
  viewNoAccounts: ['{name} has no accounts yet.', '{name} ยังไม่มีบัญชี'], viewNoTransactions: ['{name} has no transactions yet.', '{name} ยังไม่มีรายการ'],
  viewFailed: ['Unable to load {name}’s wallet.', 'โหลดข้อมูลของ {name} ไม่ได้'],
  // In the Settings of the person who can be viewed, one row for each viewer
  viewedBy: ['{name} can view your transactions and balances, and manage your account list.', '{name} ดูรายการและยอดของคุณ และจัดการรายชื่อบัญชีของคุณได้'],
  // Added while building
  choose: ['Choose', 'เลือก'], unclear: ['This amount is unclear. Type it again.', 'จำนวนเงินไม่ชัดเจน พิมพ์ใหม่อีกครั้ง'],
  balancesOutdated: ['Balances could not be updated.', 'อัปเดตยอดคงเหลือไม่ได้'], cancel: ['Cancel', 'ยกเลิก'], archive: ['Archive', 'เก็บถาวร'],

  // ---------- Exchange rates ----------
  // A rate, seen and spoken
  rateText: ['{foreign} = {baht}', '{foreign} = {baht}'], rateSpoken: ['{foreign} equals {baht}', '{foreign} เท่ากับ {baht}'],

  // Exchange Rates (from Settings)
  rates: ['Exchange Rates', 'อัตราแลกเปลี่ยน'],
  ratesShared: ['Shared list. Changes apply to everyone. Saved transactions stay as they are.', 'รายการนี้ใช้ร่วมกัน การแก้ไขมีผลกับทุกคน รายการที่บันทึกแล้วไม่เปลี่ยน'],
  ratesOnline: ['Rates for {currencies} come from the Bank of Thailand through Frankfurter. Add the others yourself.', 'อัตราของ {currencies} มาจากธนาคารแห่งประเทศไทยผ่าน Frankfurter สกุลอื่นเพิ่มเอง'], bankRate: ['Bank of Thailand', 'ธนาคารแห่งประเทศไทย'],
  noRates: ['No Rates', 'ยังไม่มีอัตรา'], noRatesNote: ['Add a rate to work out amounts and see balances in baht.', 'เพิ่มอัตราเพื่อคำนวณจำนวนเงินและดูยอดเป็นบาท'],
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
  // What filled in the other amount
  fromRate: ['With {rate} from {date}. You can change the amount.', 'คิดจาก {rate} วันที่ {date} แก้ไขจำนวนเงินได้'],
  fromRateOld: ['Old rate: {rate} from {date}, {days} days earlier. You can change the amount.', 'อัตราเก่า: {rate} วันที่ {date} ก่อนหน้า {days} วัน แก้ไขจำนวนเงินได้'],
  fromLast: ['As in the last {currency} entry, from {date}. You can change the amount.', 'คิดจากรายการ {currency} ครั้งล่าสุด วันที่ {date} แก้ไขจำนวนเงินได้'], // the person’s own, where there is no rate
  fromLastOld: ['Old amount: from a {currency} entry on {date}, {days} days earlier. You can change the amount.', 'ยอดเก่า: จากรายการ {currency} วันที่ {date} ก่อนหน้า {days} วัน แก้ไขจำนวนเงินได้'], // the prefill came from the person’s own last exchange
  fromRates: ['With {rate} from {date} and {rate2} from {date2}. You can change the amount.', 'คิดจาก {rate} วันที่ {date} และ {rate2} วันที่ {date2} แก้ไขจำนวนเงินได้'], // neither currency is baht
  gettingRate: ['Getting the rate…', 'กำลังดึงอัตรา…'], // until it is there, and then one of these
  noRate: ['No rate for {currency} yet. Enter the amount your bank shows, or add a rate.', 'ยังไม่มีอัตราของ {currency} กรอกยอดที่ธนาคารแสดง หรือเพิ่มอัตรา'], // replaces firstTime
  bahtRate: ['In baht with {rate} from {date}. Used only for totals in baht.', 'คิดเป็นบาทจาก {rate} วันที่ {date} ใช้สำหรับยอดรวมเป็นบาทเท่านั้น'], // replaces bahtNote when a rate filled it

  // A foreign account's value in baht
  aboutBaht: ['About {amount}', 'ประมาณ {amount}'], valueRate: ['With {rate} from {date}', 'จาก {rate} วันที่ {date}'],
  valueRateOld: ['With an old rate: {rate} from {date}, {days} days ago', 'จากอัตราเก่า: {rate} วันที่ {date} เมื่อ {days} วันก่อน'],
  valueDate: ['With the rate from {date}', 'จากอัตราวันที่ {date}'], // while the list of rates is not loaded
  valueNone: ['No rate for {currency}, so no value in baht.', 'ไม่มีอัตราของ {currency} จึงไม่มีมูลค่าเป็นบาท'],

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
  // On that card: the default account with its own balance, and the one word when an account or something from loans is missing from the net worth
  incomplete: ['Incomplete', 'ยังไม่ครบ'],
  defaultLine: ['Default Account · {name}', 'บัญชีเริ่มต้น · {name}'],
  // On the page behind it: what the loan app says. A total never lacks the loan profit without a word. That it is included is only spoken, after Try Again.
  loanIncluded: ['Includes {amount} loan profit not yet settled.', 'รวมกำไรสินเชื่อที่ยังไม่ได้จัดสรร {amount}'],
  loanLoading: ['Loading loan profit. Not included yet.', 'กำลังโหลดกำไรสินเชื่อ ยังไม่ได้รวม'], loanMissing: ['Loan profit unavailable. Not included.', 'โหลดกำไรสินเชื่อไม่ได้ จึงไม่ได้รวม'],
  // The same for what that business owes the person, who paid for it with their own money. Only one person has this.
  owedRow: ['Owed by the loan business', 'เงินที่ธุรกิจสินเชื่อต้องคืน'], owedIncluded: ['Includes {amount} owed by the loan business.', 'รวมเงินที่ธุรกิจสินเชื่อต้องคืน {amount}'],
  owedMissing: ['Amount owed by the loan business unavailable. Not included.', 'โหลดเงินที่ธุรกิจสินเชื่อต้องคืนไม่ได้ จึงไม่ได้รวม'],
  // The page behind the card: one row for each account, and one for the loan profit
  total: ['Total', 'รวม'], noRateRow: ['No rate. Not included.', 'ไม่มีอัตรา ไม่ได้รวม'], loanBusiness: ['Loan Business', 'ธุรกิจสินเชื่อ'], loanProfit: ['Loan profit not yet settled', 'กำไรสินเชื่อที่ยังไม่ได้จัดสรร'],
  roundedApart: ['Amounts are rounded, so they may not add up exactly.', 'จำนวนเงินปัดเศษแล้ว ผลรวมจึงอาจไม่ตรงกับยอดรวมพอดี'],
  overviewFailed: ['Unable to load net worth.', 'โหลดมูลค่าทรัพย์สินสุทธิไม่ได้'],

  // ---------- A month by category, on Overview ----------
  expenses: ['Expenses', 'รายจ่าย'], // the other part is `income`
  underOne: ['Less than 1%', 'น้อยกว่า 1%'], // spoken for <1%
  nothingIn: ['Nothing in {month}.', 'ไม่มีรายรับรายจ่ายในเดือน{month}'],
  monthFailed: ['Unable to load this month.', 'โหลดข้อมูลเดือนนี้ไม่ได้'],

  // ---------- A month, on Budgets ----------
  left: ['Left', 'คงเหลือ'], over: ['Over', 'เกินงบ'], spentWord: ['Spent', 'ใช้ไป'], // small words beside or below an amount
  ofBudget: ['{spent} of {budget} spent', 'ใช้ไป {spent} จาก {budget}'],
  outside: ['{amount} more without a budget', 'และอีก {amount} ที่ไม่มีงบ'],
  outsideMinus: ['Without a budget: {amount}', 'ไม่มีงบ: {amount}'], // refunds are more than spending there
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
  noBudgets: ['No Budgets', 'ยังไม่มีงบประมาณ'], noBudgetsNote: ['Set an amount to spend each month, by category.', 'ตั้งจำนวนที่จะใช้ต่อเดือนตามหมวดหมู่'],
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
  noneInMonth: ['No transactions in this category in {month}.', 'ไม่มีรายการในหมวดหมู่นี้ในเดือน{month}'],

  // ---------- Category icon ----------
  icon: ['Icon', 'ไอคอน'], noIcon: ['Not Chosen', 'ยังไม่ได้เลือก'],

  // ---------- Viewing another person ----------
  viewNoBudgets: ['{name} has no budgets for this month.', 'เดือนนี้ {name} ไม่มีงบประมาณ'],

  // ---------- Without a connection ----------
  offline: ['Offline', 'ออฟไลน์'], // the pill in the top bar, on every screen
  updating: ['Updating', 'กำลังอัปเดต'], // the same pill, while the figures of the last time stand there and new ones are on their way
  inAMoment: ['Available in a moment', 'ใช้ได้ในอีกสักครู่'], // said meanwhile, when something is chosen that needs them
  offlineSpoken: ['Offline. You can still add expenses and income.', 'ออฟไลน์ ยังเพิ่มรายจ่ายและรายรับได้'], // announced once when it appears; also the pill's spoken text
  onlineSpoken: ['Online again', 'กลับมาออนไลน์แล้ว'], // announced only, nothing to see. Not when `sentOne` or `sentMany` follows.
  offlineTitle: ['You’re Offline', 'คุณออฟไลน์อยู่'], // one card for each tab that has nothing to show
  offlineOverview: ['Overview appears when you are online. You can add expenses and work now.', 'ภาพรวมจะแสดงเมื่อออนไลน์ ตอนนี้เพิ่มรายจ่ายและงานได้'],
  offlineOverviewBudgets: ['Net worth and budgets appear when you are online. You can add expenses and income now.', 'มูลค่าทรัพย์สินสุทธิและงบประมาณจะแสดงเมื่อออนไลน์ ตอนนี้เพิ่มรายจ่ายและรายรับได้'],
  offlineTransactions: ['Earlier transactions appear when you are online. You can add expenses and income now.', 'รายการก่อนหน้าจะแสดงเมื่อออนไลน์ ตอนนี้เพิ่มรายจ่ายและรายรับได้'],
  offlineBudgets: ['Budgets appear when you are online.', 'งบประมาณจะแสดงเมื่อออนไลน์'],
  offlineIncome: ['Income appears when you are online. You can add work and income now.', 'รายรับจะแสดงเมื่อออนไลน์ ตอนนี้เพิ่มงานและรายรับได้'],
  offlineAccounts: ['Accounts and balances appear when you are online.', 'บัญชีและยอดคงเหลือจะแสดงเมื่อออนไลน์'],
  offlineHere: ['This appears when you are online.', 'ส่วนนี้จะแสดงเมื่อออนไลน์'], // any other part that cannot load: another month, Show More, Categories, Rates
  offlineSettings: ['Settings can be changed when you are online.', 'เปลี่ยนการตั้งค่าได้เมื่อออนไลน์'],
  figuresFrom: ['Figures from {time}.', 'ตัวเลขเมื่อ {time}'], // the connection dropped with figures on screen. {time} "14:32", or "24 Dec, 14:32" when not today
  noAccountOffline: ['Add an account first. That needs a connection.', 'เพิ่มบัญชีก่อน ต้องเชื่อมต่ออินเทอร์เน็ต'],
  firstTitle: ['Connect to Get Started', 'เชื่อมต่อเพื่อเริ่มใช้งาน'], // new device or signed out
  firstText: ['Sign in once with a connection. After that you can add expenses and income offline.', 'ลงชื่อเข้าใช้ครั้งแรกขณะมีอินเทอร์เน็ต หลังจากนั้นเพิ่มรายจ่ายและรายรับแบบออฟไลน์ได้'],
  firstLoad: ['Open the app once with a connection. After that you can add expenses and income offline.', 'เปิดแอปครั้งแรกขณะมีอินเทอร์เน็ต หลังจากนั้นเพิ่มรายจ่ายและรายรับแบบออฟไลน์ได้'], // signed in, but nothing is stored here

  // ---------- Adding an expense ----------
  savesHere: ['Offline: saved on this device, sent when you are online.', 'ออฟไลน์: บันทึกไว้ในอุปกรณ์นี้ และส่งเมื่อออนไลน์'], // the first line of the form, before saving
  savedHere: ['{amount} saved on this device. Waiting to send.', 'บันทึก {amount} ไว้ในอุปกรณ์นี้แล้ว รอส่ง'],
  savedHerePlain: ['Saved on this device. Waiting to send.', 'บันทึกไว้ในอุปกรณ์นี้แล้ว รอส่ง'], // where `savedPlain` is used today
  noRateOffline: ['No rate for {currency} on this device. Enter the amount yourself.', 'ไม่มีอัตราของ {currency} ในอุปกรณ์นี้ กรอกจำนวนเงินเอง'],
  notStored: ['Could not save on this device. Keep this open and save again when you are online.', 'บันทึกในอุปกรณ์นี้ไม่ได้ เปิดหน้านี้ไว้ แล้วบันทึกอีกครั้งเมื่อออนไลน์'],
  formOffline: ['You’re offline. Keep this open and save when you are online.', 'คุณออฟไลน์อยู่ เปิดหน้านี้ไว้ แล้วบันทึกเมื่อออนไลน์'], // every other form

  // ---------- Waiting expenses ----------
  waiting: ['Waiting to Send', 'รอส่ง'], // group on Transactions, row on Overview
  waitingSpoken: ['Waiting to send, {count}', 'รอส่ง {count} รายการ'],
  waitingNote: ['Not in your figures yet. Sent while the app is open and online.', 'ยังไม่รวมในตัวเลข ส่งเมื่อเปิดแอปและออนไลน์'],
  notCountedOne: ['1 entry waiting to send is not included.', 'ยังไม่รวม 1 รายการที่รอส่ง'],
  notCounted: ['{count} entries waiting to send are not included.', 'ยังไม่รวม {count} รายการที่รอส่ง'], // Overview, Budgets, Accounts, one account
  sending: ['Sending', 'กำลังส่ง'], // small word at the right of a row
  noReplyYet: ['Checking if this was sent. It cannot be changed yet.', 'กำลังตรวจสอบว่าส่งแล้วหรือยัง ยังแก้ไขไม่ได้'],
  sendNow: ['Send Now', 'ส่งเลย'],
  sentOne: ['1 entry sent', 'ส่ง 1 รายการแล้ว'], sentMany: ['{count} entries sent', 'ส่ง {count} รายการแล้ว'],
  deleteExpense: ['Delete Expense', 'ลบรายจ่าย'], waitingDeleted: ['Entry deleted', 'ลบรายการแล้ว'], waitingRestored: ['Entry restored', 'กู้คืนรายการแล้ว'],
  alreadySent: ['Already sent. Open it in Transactions to change it.', 'ส่งแล้ว เปิดในหน้ารายการเพื่อแก้ไข'], // it was sent while its sheet was open

  alreadySentWork: ['Already sent. Open it in Income to change it.', 'ส่งแล้ว เปิดในหน้ารายรับเพื่อแก้ไข'], // the same for work
  noReplyKept: ['No reply yet. {amount} is kept on this device.', 'ยังไม่ได้รับการตอบกลับ เก็บ {amount} ไว้ในอุปกรณ์นี้แล้ว'], // saved online, but no answer came
  waitingNewer: ['Update the app to see entries waiting on this device.', 'อัปเดตแอปเพื่อดูรายการที่รออยู่ในอุปกรณ์นี้'], // storage written by a newer version

  // ---------- Not accepted ----------
  refusedOne: ['1 entry was not accepted', 'มี 1 รายการที่ส่งไม่ผ่าน'], refusedMany: ['{count} entries were not accepted', 'มี {count} รายการที่ส่งไม่ผ่าน'],
  check: ['Check', 'ตรวจสอบ'], // button beside it, leads to Transactions
  refusedDate: ['Not accepted: check the date.', 'ส่งไม่ผ่าน: ตรวจสอบวันที่'],
  refusedOther: ['Not accepted. Check the details and save again, or delete it.', 'ส่งไม่ผ่าน ตรวจสอบรายละเอียดแล้วบันทึกอีกครั้ง หรือลบ'],

  // ---------- Signing out, sign-in ended, access withdrawn, new version ----------
  leaveOne: ['1 entry is waiting on this device. Signing out deletes it.', 'มี 1 รายการรออยู่ในอุปกรณ์นี้ หากออกจากระบบ รายการนี้จะถูกลบ'],
  leaveMany: ['{count} entries are waiting on this device. Signing out deletes them.', 'มี {count} รายการรออยู่ในอุปกรณ์นี้ หากออกจากระบบ รายการเหล่านี้จะถูกลบ'],
  leaveOffline: ['Signing in again needs a connection.', 'การลงชื่อเข้าใช้อีกครั้งต้องใช้อินเทอร์เน็ต'], // second sentence of the question while offline, also with nothing waiting
  deleteAndLeave: ['Delete and Sign Out', 'ลบและออกจากระบบ'],
  endedWaiting: ['Your sign-in has ended. Entries waiting on this device are kept. Sign in again to send them.', 'การลงชื่อเข้าใช้สิ้นสุดแล้ว รายการที่รอส่งยังอยู่ในอุปกรณ์นี้ ลงชื่อเข้าใช้อีกครั้งเพื่อส่ง'],
  noAccessOne: ['1 entry is waiting on this device. It stays here until you sign out.', 'มี 1 รายการรออยู่ในอุปกรณ์นี้ และจะอยู่จนกว่าจะออกจากระบบ'],
  noAccessMany: ['{count} entries are waiting on this device. They stay here until you sign out.', 'มี {count} รายการรออยู่ในอุปกรณ์นี้ และจะอยู่จนกว่าจะออกจากระบบ'],
  // Signing out stops when the device does not let go of them.
  notRemoved: ['Could not delete the entries on this device. You are still signed in. Try again.', 'ลบรายการในอุปกรณ์นี้ไม่ได้ คุณยังลงชื่อเข้าใช้อยู่ ลองอีกครั้ง'],

  // ---------- Bottom bar and More ----------
  // The tab and the title of its screen: `more`. The row for a transfer: `transfer`. Both exist.
  addGroup: ['Add', 'เพิ่ม'], // spoken name of the two buttons together
  addGroupFor: ['Add for {name}', 'เพิ่มให้ {name}'], // the same with full control
  // Labels under the buttons: `expense` and `work`. Spoken names: `addExpense` and `addWork`.
  transferOffline: ['Transfers can be added when you are online.', 'เพิ่มการโอนได้เมื่อออนไลน์'], // said when one is chosen offline
  // Notes on More, offline: with a transfer, and where nothing can be changed.
  moreOffline: ['Categories and transfers are available when you are online.', 'หมวดหมู่และการโอนใช้ได้เมื่อออนไลน์'], categoriesOffline: ['Categories are available when you are online.', 'หมวดหมู่ใช้ได้เมื่อออนไลน์'],

  // ---------- Default account ----------
  defaultAccount: ['Default Account', 'บัญชีเริ่มต้น'], // the switch on the screen of an account
  yes: ['Yes', 'ใช่'], no: ['No', 'ไม่ใช่'], // in its place offline and where nothing can be changed
  defaultMark: ['Default', 'บัญชีเริ่มต้น'], // the mark in the list
  // Under the switch: on; off while another account has it; off and none has it.
  defaultNote: ['Chosen for new entries.', 'เลือกไว้ให้สำหรับรายการใหม่'],
  defaultOther: ['The default is {account}. Turn on to use this account instead.', 'บัญชีเริ่มต้นคือ {account} เปิดเพื่อใช้บัญชีนี้แทน'],
  noDefaultNote: ['Without one, new entries use the last account.', 'หากไม่มี รายการใหม่จะใช้บัญชีล่าสุด'],
  defaultArchived: ['It was the default. Choose another if you like.', 'บัญชีนี้เคยเป็นบัญชีเริ่มต้น เลือกบัญชีอื่นได้'], // second sentence after archiving it

  // ---------- Expense form ----------
  chooseCategory: ['Choose Category', 'เลือกหมวดหมู่'], // title of the window
  moreCategories: ['More categories', 'หมวดหมู่เพิ่มเติม'], moreChosen: ['{category}, more categories', '{category}, หมวดหมู่เพิ่มเติม'], // spoken names of the chip
  merchant: ['Merchant', 'ร้านค้า'],
  selectMerchant: ['Select', 'เลือก'], // on the row, right of "Merchant"
  merchantTitle: ['Select Merchant', 'เลือกร้านค้า'],
  merchantField: ['Search or add', 'ค้นหาหรือเพิ่ม'], // hint in the field; its name is `merchant`
  merchantsFor: ['Often for {category}', 'ใช้บ่อยสำหรับ{category}'], merchantsOften: ['Often Used', 'ใช้บ่อย'],
  merchantAdd: ['Add “{name}”', 'เพิ่ม “{name}”'],
  merchantNone: ['No Merchant', 'ไม่ระบุร้านค้า'], // takes it away; only when one is chosen
  merchantEmpty: ['No merchants yet. Type a name to add one.', 'ยังไม่มีร้านค้า พิมพ์ชื่อเพื่อเพิ่ม'],
  merchantFound: ['{count} merchants', 'ร้านค้า {count} แห่ง'], merchantFoundOne: ['1 merchant', 'ร้านค้า 1 แห่ง'], merchantFoundNone: ['No match', 'ไม่พบร้านค้า'], // spoken while typing

  // ---------- Work and Income ----------
  // Work is done first and paid later. The tab and the title of its screen: `income`. The button on that screen: `addIncome`.
  work: ['Work', 'งาน'], addWork: ['Add Work', 'เพิ่มงาน'], editWork: ['Edit Work', 'แก้ไขงาน'], // `work` is also the button in the bar and the part of Categories
  paidSwitch: ['Already Paid', 'ได้รับเงินแล้ว'], workDay: ['Work Day', 'วันที่ทำงาน'], paidOn: ['Paid On', 'วันที่ได้รับเงิน'],
  notPaidYet: ['Not Paid Yet', 'ยังไม่ได้รับเงิน'], notPaid: ['Not Paid', 'ยังไม่ได้รับ'], // the block, and the label on each row in it
  paidIn: ['Paid in {month}', 'ได้รับเงินในเดือน{month}'], paid: ['Paid', 'ได้รับแล้ว'],
  paidDay: ['Paid {day}', 'ได้รับ {day}'], // in the row of work that was paid on another day
  markPaid: ['Mark as Paid', 'บันทึกว่าได้รับเงินแล้ว'], markUnpaid: ['Mark as Not Paid', 'เปลี่ยนเป็นยังไม่ได้รับเงิน'],
  markedPaid: ['Marked as paid', 'บันทึกแล้วว่าได้รับเงิน'], markedUnpaid: ['Marked as not paid', 'เปลี่ยนกลับเป็นยังไม่ได้รับเงิน'],
  // Several at once: the sum of what is ticked, beside that of everything, and its count under it. The button and the title of its window (`markPaid` for one), and what is said after it.
  selectAll: ['Select All', 'เลือกทั้งหมด'],
  ticked: ['{count} selected', 'เลือกแล้ว {count} รายการ'], tickedUnknown: ['{count} without a rate', '{count} รายการไม่มีอัตรา'],
  payMany: ['Mark {count} as Paid', 'บันทึกว่าได้รับเงินแล้ว {count}\u00a0รายการ'],
  markedPaidMany: ['{count} marked as paid', 'บันทึกแล้วว่าได้รับเงิน {count} รายการ'], markedUnpaidMany: ['{count} marked as not paid', 'เปลี่ยนกลับเป็นยังไม่ได้รับเงิน {count} รายการ'],
  changedElsewhere: ['{count} changed on another device.', 'มีการแก้ไข {count} รายการจากอุปกรณ์อื่น'], // in a group that was to be taken back
  noRateHere: ['No rate for {currency}.', 'ไม่มีอัตราของ {currency}'], noRateOne: ['No rate for {currency}. Mark it as paid on its own.', 'ไม่มีอัตราของ {currency} บันทึกรายการนี้แยกต่างหาก'], noRateMany: ['No rate for {currency}. Mark these as paid on their own.', 'ไม่มีอัตราของ {currency} บันทึกรายการเหล่านี้แยกต่างหาก'],
  alreadyPaid: ['Already marked as paid', 'รายการนี้ได้รับเงินแล้ว'], notMarkedPaid: ['Not marked as paid', 'รายการนี้ยังไม่ได้รับเงิน'],
  nothingPaid: ['Nothing paid in {month}', 'ไม่มีเงินที่ได้รับในเดือน{month}'],
  withoutRate: ['{count} without a rate. Not included.', '{count} รายการไม่มีอัตรา ไม่ได้รวม'],
  incomeFailed: ['Unable to load income.', 'โหลดรายรับไม่ได้'],
  noWorkCategory: ['Add a work category in Categories first.', 'เพิ่มหมวดหมู่งานในหน้าหมวดหมู่ก่อน'],
  deleteWork: ['Delete Work', 'ลบงาน'], askWork: ['Delete this work entry?', 'ลบงานนี้ใช่ไหม'], workDeleted: ['Work deleted', 'ลบงานแล้ว'], workRestored: ['Work restored', 'กู้คืนงานแล้ว'],

  // ---------- Order of the categories ----------
  editList: ['Edit', 'แก้ไข'], editOrder: ['Edit order', 'แก้ไขลำดับ'], // the button, and its spoken name
  doneOrder: ['Done', 'เสร็จสิ้น'],
  orderOwn: ['Each person has their own order.', 'แต่ละคนมีลำดับของตนเอง'], // after `categoriesShared`
  orderSplit: ['The first 5 show on the form. The rest are under More.', '5 รายการแรกแสดงในแบบฟอร์ม ที่เหลืออยู่ในเพิ่มเติม'],
  moveName: ['Move {category}', 'ย้าย {category}'], movedTo: ['{category}, {place} of {count}', '{category} ลำดับที่ {place} จาก {count}'], // the handle, and what is said after a move
  moveTop: ['Move to Top', 'ย้ายไปบนสุด'], moveUp: ['Move Up', 'เลื่อนขึ้น'], moveDown: ['Move Down', 'เลื่อนลง'], moveBottom: ['Move to Bottom', 'ย้ายไปล่างสุด'],
  orderFailed: ['Order not saved.', 'ยังไม่ได้บันทึกลำดับ'], // with Try Again

  // ---------- The other person's app ----------
  // {name} is that person. `yourAccount` becomes `account` there.
  openWallet: ['Open {name}’s Wallet', 'เปิดข้อมูลของ {name}'], // row on More, and the title of the choice.
  chooseRead: ['Read Only', 'ดูอย่างเดียว'], chooseReadNote: ['See everything, change nothing.', 'ดูได้ทั้งหมด แต่แก้ไขไม่ได้'],
  chooseControl: ['Full Control', 'ควบคุมทั้งหมด'], chooseControlNote: ['Add, change and delete {name}’s records.', 'เพิ่ม แก้ไข และลบรายการของ {name} ได้'],
  control: ['Full control: {name}', 'ควบคุมทั้งหมด: {name}'], controlNote: ['You are changing their records', 'คุณกำลังแก้ไขรายการของคนนี้'], // strip
  controlOn: ['Full control. Changes go into {name}’s records.', 'ควบคุมทั้งหมด การแก้ไขจะบันทึกในรายการของ {name}'], // spoken once when it starts
  controlForm: ['For {name}, in their records', 'สำหรับ {name} บันทึกในรายการของคนนี้'], // band in every form
  saveFor: ['{action} for {name}', '{action} สำหรับ {name}'], // spoken name of Save: "Save 420 THB for …"
  doneFor: ['For {name}: {message}', 'สำหรับ {name}: {message}'], // around every message after a change of that person's own records
  controlOffline: ['You’re offline. Nothing can be saved for {name}.', 'คุณออฟไลน์อยู่ บันทึกให้ {name} ไม่ได้'], // message, and first line of a form
  deletedForBoth: ['Transfer deleted for both', 'ลบการโอนของทั้งสองคนแล้ว'], // instead of `deletedBoth`
  exitView: ['Exit {name}’s wallet', 'ออกจากข้อมูลของ {name}'], // spoken name of the Exit button
  backToOwn: ['Back in your own wallet', 'กลับมาที่ข้อมูลของคุณแล้ว'], // spoken once after Exit
  viewLoading: ['Loading {name}’s wallet', 'กำลังโหลดข้อมูลของ {name}'],
  walletEnded: ['You can no longer open {name}’s wallet.', 'คุณเปิดข้อมูลของ {name} ไม่ได้แล้ว'],
  saveUnknown: ['This may have been saved. Check {name}’s transactions.', 'รายการนี้อาจบันทึกแล้ว โปรดตรวจสอบรายการของ {name}'], // no answer to a save, and then the right was gone
  controlEnded: ['Not saved. You can no longer open {name}’s wallet.', 'ยังไม่ได้บันทึก คุณเปิดข้อมูลของ {name} ไม่ได้แล้ว'], // a save was refused because the right is gone
  detailExpense: ['Expense', 'รายจ่าย'], detailIncome: ['Income', 'รายรับ'], detailTransfer: ['Transfer', 'โอน'], detailRefund: ['Refund', 'เงินคืน'], // titles of the details

  // History of a record. {name} is the one who did it, and never the record's owner.
  addedBy: ['Added by {name}', 'เพิ่มโดย {name}'], changedBy: ['Changed by {name}', 'แก้ไขโดย {name}'], deletedBy: ['Deleted by {name}', 'ลบโดย {name}'],

  // ---------- Gold ----------
  // It is weighed in baht, so a weight is always {weight} "3 baht gold" and money is always THB. No line may break inside a weight.
  gold: ['Gold', 'ทองคำ'], goldWeight: ['{weight}\u00a0baht\u00a0gold', '{weight}\u00a0บาท\u2060ทอง'], goldSpoken: ['{weight} baht of gold', 'ทองคำ {weight} บาท'], goldUnit: ['baht\u00a0gold', 'บาท\u2060ทอง'],
  worthToday: ['Worth Today', 'มูลค่าวันนี้'], worthThen: ['Worth', 'มูลค่า'], buy: ['Buy', 'ซื้อ'], sell: ['Sell', 'ขาย'],
  averageCost: ['Average Cost', 'ต้นทุนเฉลี่ย'], goldPriceToday: ['Gold Price Today', 'ราคารับซื้อวันนี้'], goldPriceLast: ['Gold Price', 'ราคารับซื้อ'], goldPer: ['For 1\u00a0baht\u00a0gold, 96.5% bar', 'ทองคำแท่ง 96.5% น้ำหนัก 1\u00a0บาท'],
  // Rows: in the gold account {weight} is only the number
  bought: ['Bought {weight}', 'ซื้อ {weight}'], sold: ['Sold {weight}', 'ขาย {weight}'], each: ['{amount} each', 'บาทละ {amount}'],
  cost: ['Cost', 'ต้นทุน'], profit: ['Profit', 'กำไร'], loss: ['Loss', 'ขาดทุน'], profitOf: ['Profit, {amount}', 'กำไร {amount}'], lossOf: ['Loss, {amount}', 'ขาดทุน {amount}'], // the last two only spoken
  // The sheets to buy and to sell
  buyGold: ['Buy Gold', 'ซื้อทอง'], sellGold: ['Sell Gold', 'ขายทอง'], editBuy: ['Edit Purchase', 'แก้ไขการซื้อ'], editSell: ['Edit Sale', 'แก้ไขการขาย'],
  weight: ['Weight', 'น้ำหนัก'], pricePerBaht: ['Price per Baht Gold', 'ราคาต่อบาททอง'], totalPaid: ['Total Paid', 'จ่ายทั้งหมด'], totalReceived: ['Total Received', 'ได้รับเงินทั้งหมด'], payFrom: ['Pay From', 'จ่ายจาก'],
  priceToday: ['Today’s price. Change it to what you paid.', 'ราคาวันนี้ แก้เป็นราคาที่จ่ายจริงได้'], priceOfDay: ['Price of {date}', 'ราคาวันที่ {date}'],
  notEnoughGold: ['Not enough gold on that day.', 'ทองไม่พอในวันนั้น'], noBahtAccount: ['Add a THB account first.', 'เพิ่มบัญชี THB ก่อน'],
  askBuy: ['Delete this purchase?', 'ลบการซื้อนี้ใช่ไหม'], askSell: ['Delete this sale?', 'ลบการขายนี้ใช่ไหม'],
  goldOwned: ['Gold You Already Own', 'ทองที่มีอยู่แล้ว'],
  // The price, among the rates
  noPrice: ['No price. Not included.', 'ไม่มีราคา ไม่ได้รวม'], addPrice: ['Add Gold Price', 'เพิ่มราคาทอง'], editPrice: ['Edit Gold Price', 'แก้ไขราคาทอง'], deletePrice: ['Delete Price', 'ลบราคา'], priceWhole: ['Whole baht only.', 'ใส่เป็นบาทเต็มเท่านั้น'],
  priceDeleted: ['Price deleted', 'ลบราคาแล้ว'], priceRestored: ['Price restored', 'กู้คืนราคาแล้ว'], goldTraders: ['Gold Traders Association', 'สมาคมค้าทองคำ'],
} satisfies Record<string, Label>;

export type Word = keyof typeof words;
export type Say = (word: Word, values?: Record<string, string>) => string;
/** Gives the wording in this language. */
export const sayIn = (language: Language): Say => (word, values = {}) => (words[word] as Label)[language === 'th' ? 1 : 0].replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);
export const useSay = (): Say => sayIn(useLanguage().language);
/** The same where a part is more than plain text, such as a rate that is spoken in other words than it is written. */
export function useSayParts(): (word: Word, values: Record<string, ReactNode>) => ReactNode {
  const {t} = useLanguage();
  return (word, values) => t(...words[word] as Label).split(/\{(\w+)\}/g).map((part, index) => createElement(Fragment, {key: String(index)}, index % 2 ? values[part] : part));
}
