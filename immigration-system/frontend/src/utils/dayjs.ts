/**
 * Day.js configuration for antd DatePicker compatibility
 * This ensures all required plugins are loaded and configured properly
 */

import dayjs from 'dayjs';

// Import all required locale files
import 'dayjs/locale/zh-cn';
import 'dayjs/locale/en';

// Import all required plugins
import customParseFormat from 'dayjs/plugin/customParseFormat';
import advancedFormat from 'dayjs/plugin/advancedFormat';
import weekday from 'dayjs/plugin/weekday';
import localeData from 'dayjs/plugin/localeData';
import weekOfYear from 'dayjs/plugin/weekOfYear';
import weekYear from 'dayjs/plugin/weekYear';
import quarterOfYear from 'dayjs/plugin/quarterOfYear';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import relativeTime from 'dayjs/plugin/relativeTime';
import duration from 'dayjs/plugin/duration';

// Extend dayjs with all plugins required by antd
dayjs.extend(customParseFormat);
dayjs.extend(advancedFormat);
dayjs.extend(weekday);
dayjs.extend(localeData);
dayjs.extend(weekOfYear);
dayjs.extend(weekYear);
dayjs.extend(quarterOfYear);
dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(relativeTime);
dayjs.extend(duration);

// Set default locale
dayjs.locale('zh-cn');

// Configure global dayjs for antd compatibility
declare global {
  interface Window {
    dayjs: typeof dayjs;
  }
}

// Set global dayjs for antd
if (typeof window !== 'undefined') {
  window.dayjs = dayjs;
}

// Export configured dayjs instance
export default dayjs;

// Export a function to create properly configured dayjs instances
export const createDayjs = (date?: any) => {
  return dayjs(date);
};

// Export locale configuration helpers
export const setLocale = (locale: string) => {
  dayjs.locale(locale);
};

export const getLocale = () => {
  return dayjs.Ls[dayjs.locale()];
};