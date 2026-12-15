'use strict';

/* لائحة التخصصات الحرفية والمدن — مشتركة بين السيرفر وسكريبت تضمين البيانات */

const SPECIALTIES = [
  { label: 'البناء', emoji: '🧱', icon: 'assets/icons/categories/construction.svg' },
  { label: 'الكهرباء', emoji: '⚡', icon: 'assets/icons/categories/electricity.svg' },
  { label: 'السباكة', emoji: '🔧', icon: 'assets/icons/categories/plumbing.svg' },
  { label: 'الصباغة', emoji: '🎨', icon: 'assets/icons/categories/painting.svg' },
  { label: 'النجارة', emoji: '🪚', icon: 'assets/icons/categories/carpentry.svg' },
  { label: 'البلاط والزليج', emoji: '🟦', icon: 'assets/icons/categories/tiles.svg' },
  { label: 'الجبص والديكور', emoji: '🏛️', icon: 'assets/icons/categories/plaster.svg' },
  { label: 'الحدادة', emoji: '⚒️', icon: 'assets/icons/categories/blacksmith.svg' },
  { label: 'الألمنيوم والزجاج', emoji: '🪟', icon: 'assets/icons/categories/aluminum.svg' },
  { label: 'التكييف والتبريد', emoji: '❄️', icon: 'assets/icons/categories/cooling.svg' },
  { label: 'السقف والطين', emoji: '🏠', icon: 'assets/icons/categories/roofing.svg' },
  { label: 'البستنة', emoji: '🌿', icon: 'assets/icons/categories/gardening.svg' },
  { label: 'التنظيف', emoji: '🧹', icon: 'assets/icons/categories/cleaning.svg' },
  { label: 'النقل والمناولة', emoji: '🚚', icon: 'assets/icons/categories/transport.svg' },
  { label: 'حفر الآبار', emoji: '⛏️', icon: 'assets/icons/categories/wells.svg' },
  { label: 'التصليح العام', emoji: '🛠️', icon: 'assets/icons/categories/general.svg' },
];

const CITIES = [
  'تخمارت',
  'البوازيد',
  'الطوهرية',
  'الكسارنة',
  'ولاد بليل',
  'تخمارت البالية',
  'القرشة',
  'قرية صفراء',
  'العقبة',
  'قرية بنيران',
  'قرية دقداق',
];

// الامتيازات اللي كيمنحها المسؤول من لوحة التحكم
const BADGES = [
  { key: 'trusted', label: 'معتمد', emoji: '🤝', icon: 'assets/icons/badges/trusted.svg', desc: 'كتمنح للحرفيين الموثوقين من الإدارة.' },
  { key: 'top_rated', label: 'الأعلى تقييماً', emoji: '🏆', icon: 'assets/icons/badges/top_rated.svg', desc: 'للحرفيين اللي عندهم أعلى المعدلات.' },
  { key: 'fast', label: 'سريع الاستجابة', emoji: '⚡', icon: 'assets/icons/badges/fast.svg', desc: 'للحرفي اللي يرد بسرعة على الطلبات.' },
  { key: 'professional', label: 'احترافي', emoji: '💼', icon: 'assets/icons/badges/professional.svg', desc: 'للخدمة النظيفة والاحترافية.' },
  { key: 'loyal', label: 'حرفي نشط', emoji: '🔥', icon: 'assets/icons/badges/loyal.svg', desc: 'للحرفي النشط دايماً في بريكول تخمارت.' },
  { key: 'quality', label: 'جودة عالية', emoji: '💎', icon: 'assets/icons/badges/quality.svg', desc: 'لجودة الخدمة العالية اللي يرضى بها الناس.' },
];

module.exports = { SPECIALTIES, CITIES, BADGES };
