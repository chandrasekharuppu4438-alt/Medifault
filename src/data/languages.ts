export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  region: string;
  rtl?: boolean;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', region: 'Global' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', region: 'India' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', region: 'India' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', region: 'India' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', region: 'India' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', region: 'India' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', region: 'India / Bangladesh' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', region: 'India' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', region: 'India' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', region: 'India / Pakistan' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', region: 'South Asia', rtl: true },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', region: 'India' },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া', region: 'India' },
  { code: 'ne', name: 'Nepali', nativeName: 'नेपाली', region: 'Nepal / India' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', region: 'Europe / Americas' },
  { code: 'fr', name: 'French', nativeName: 'Français', region: 'Europe / Africa' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', region: 'Europe' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', region: 'Europe' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', region: 'Europe / Americas' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', region: 'Middle East / North Africa', rtl: true },
  { code: 'zh', name: 'Chinese (Simplified)', nativeName: '简体中文', region: 'East Asia' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '繁體中文', region: 'East Asia' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', region: 'East Asia' },
  { code: 'ko', name: 'Korean', nativeName: '한국어', region: 'East Asia' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', region: 'Eastern Europe / Asia' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', region: 'Turkey' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', region: 'Southeast Asia' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย', region: 'Southeast Asia' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', region: 'Southeast Asia' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', region: 'Southeast Asia' },
  { code: 'tl', name: 'Filipino', nativeName: 'Filipino', region: 'Southeast Asia' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands', region: 'Europe' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski', region: 'Europe' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська', region: 'Europe' },
  { code: 'ro', name: 'Romanian', nativeName: 'Română', region: 'Europe' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά', region: 'Europe' },
  { code: 'cs', name: 'Czech', nativeName: 'Čeština', region: 'Europe' },
  { code: 'hu', name: 'Hungarian', nativeName: 'Magyar', region: 'Europe' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska', region: 'Europe' },
  { code: 'da', name: 'Danish', nativeName: 'Dansk', region: 'Europe' },
  { code: 'fi', name: 'Finnish', nativeName: 'Suomi', region: 'Europe' },
  { code: 'no', name: 'Norwegian', nativeName: 'Norsk', region: 'Europe' },
  { code: 'he', name: 'Hebrew', nativeName: 'עברית', region: 'Middle East', rtl: true },
  { code: 'fa', name: 'Persian', nativeName: 'فارسی', region: 'Middle East', rtl: true },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', region: 'East Africa' },
  { code: 'am', name: 'Amharic', nativeName: 'አማርኛ', region: 'East Africa' },
  { code: 'yo', name: 'Yoruba', nativeName: 'Yorùbá', region: 'West Africa' },
  { code: 'ha', name: 'Hausa', nativeName: 'Hausa', region: 'West Africa' },
  { code: 'zu', name: 'Zulu', nativeName: 'isiZulu', region: 'Southern Africa' },
  { code: 'af', name: 'Afrikaans', nativeName: 'Afrikaans', region: 'Southern Africa' },
  { code: 'si', name: 'Sinhala', nativeName: 'සිංහල', region: 'Sri Lanka' },
  { code: 'my', name: 'Burmese', nativeName: 'မြန်မာဘာသာ', region: 'Southeast Asia' },
  { code: 'km', name: 'Khmer', nativeName: 'ភាសាខ្មែរ', region: 'Southeast Asia' },
  { code: 'bg', name: 'Bulgarian', nativeName: 'Български', region: 'Europe' },
];

export function getLanguageByCode(code: string): LanguageOption {
  return (
    SUPPORTED_LANGUAGES.find((lang) => lang.code === code) ?? SUPPORTED_LANGUAGES[0]
  );
}