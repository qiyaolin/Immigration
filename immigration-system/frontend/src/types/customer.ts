export interface CustomerProfile {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  chinese_name?: string;
  phone: string;
  wechat?: string;
  date_of_birth: Date;
  passport_number?: string;
  current_address?: string;
  preferred_language: 'zh-CN' | 'zh-TW' | 'en' | 'fr';
  source_channel?: string;
  created_at: Date;
}