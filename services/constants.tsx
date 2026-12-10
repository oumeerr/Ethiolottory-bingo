
export const COLORS = {
  primary: '#2563EB',
  action: '#F97316',
  bg: '#FDFCFB',
  text: '#0F172A',
  muted: '#64748B',
};

export const ETHIOPIAN_BANKS = [
  "Telebirr",
  "CBE Birr",
  "Commercial Bank of Ethiopia (CBE)",
  "Awash Bank",
  "Dashen Bank",
  "Bank of Abyssinia",
  "Wegagen Bank",
  "United Bank",
  "Nib International Bank",
  "Cooperative Bank of Oromia",
  "Zemen Bank",
  "Oromia International Bank",
  "Bunna Bank",
  "Berhan Bank",
  "Abay Bank",
  "Addis International Bank",
  "Debub Global Bank",
  "Enat Bank",
  "Hijra Bank",
  "Zad Bank",
  "Amana Bank"
];

export const BET_AMOUNTS = [10, 20, 50, 100, 200, 500, 1000];
export const MINI_BET_AMOUNTS = [5, 10, 15, 20, 25, 50, 100];

export const TRANSLATIONS: Record<string, Record<string, string>> = {
  en: {
    home: 'Home',
    wallet: 'Wallet',
    leaderboard: 'Hall of Fame',
    howToPlay: 'Guide',
    history: 'History',
    play: 'Play Now',
    stake: 'Stake',
    exit: 'Back',
    balance: 'Balance',
    deposit: 'Deposit',
    withdraw: 'Withdraw',
    transfer: 'Transfer',
    settings: 'Settings',
  },
  am: {
    home: 'ዋና ገጽ',
    wallet: 'ኪሴ',
    leaderboard: 'ደረጃዎች',
    howToPlay: 'እንዴት ይጫወታል',
    history: 'ታሪኬ',
    play: 'ተጫወት',
    stake: 'እወራረዳለሁ',
    exit: 'ተመለስ',
    balance: 'ያለኝ ብር',
    deposit: 'ብር አስገባ',
    withdraw: 'ብር አውጣ',
    transfer: 'ብር ላክ',
    settings: 'መቼቶች',
  }
};

export { generateCard, generateMiniCard } from '../lib/bingoCards';

