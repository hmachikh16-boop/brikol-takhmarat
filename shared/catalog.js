'use strict';

/* لائحة التخصصات الحرفية والمدن — مشتركة بين السيرفر وسكريبت تضمين البيانات */

const SPECIALTIES = [
  { label: 'البناء', emoji: '🧱', icon: 'assets/icons/categories/construction.jpg' },
  { label: 'الكهرباء', emoji: '⚡', icon: 'assets/icons/categories/electricity.jpg' },
  { label: 'السباكة', emoji: '🔧', icon: 'assets/icons/categories/plumbing.jpg' },
  { label: 'الصباغة', emoji: '🎨', icon: 'assets/icons/categories/painting.jpg' },
  { label: 'النجارة', emoji: '🪚', icon: 'assets/icons/categories/carpentry.jpg' },
  { label: 'البلاط والزليج', emoji: '🟦', icon: 'assets/icons/categories/tiles.jpg' },
  { label: 'الجبص والديكور', emoji: '🏛️', icon: 'assets/icons/categories/plaster.jpg' },
  { label: 'الحدادة', emoji: '⚒️', icon: 'assets/icons/categories/blacksmith.jpg' },
  { label: 'الألمنيوم والزجاج', emoji: '🪟', icon: 'assets/icons/categories/aluminum.jpg' },
  { label: 'التكييف والتبريد', emoji: '❄️', icon: 'assets/icons/categories/cooling.jpg' },
  { label: 'السقف والطين', emoji: '🏠', icon: 'assets/icons/categories/roofing.jpg' },
  { label: 'البستنة', emoji: '🌿', icon: 'assets/icons/categories/gardening.jpg' },
  { label: 'التنظيف', emoji: '🧹', icon: 'assets/icons/categories/cleaning.jpg' },
  { label: 'النقل والمناولة', emoji: '🚚', icon: 'assets/icons/categories/transport.jpg' },
  { label: 'حفر الآبار', emoji: '⛏️', icon: 'assets/icons/categories/wells.jpg' },
  { label: 'التصليح العام', emoji: '🛠️', icon: 'assets/icons/categories/general.jpg' },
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
  { key: 'trusted', label: 'معتمد', emoji: '🤝', desc: 'كتمنح للحرفيين الموثوقين من الإدارة.' },
  { key: 'top_rated', label: 'الأعلى تقييماً', emoji: '🏆', desc: 'للحرفيين اللي عندهم أعلى المعدلات.' },
  { key: 'fast', label: 'سريع الاستجابة', emoji: '⚡', desc: 'للحرفي اللي يرد بسرعة على الطلبات.' },
  { key: 'professional', label: 'احترافي', emoji: '💼', desc: 'للخدمة النظيفة والاحترافية.' },
  { key: 'loyal', label: 'حرفي نشط', emoji: '🔥', desc: 'للحرفي النشط دايماً في بريكول تخمارت.' },
  { key: 'quality', label: 'جودة عالية', emoji: '💎', desc: 'لجودة الخدمة العالية اللي يرضى بها الناس.' },
];

module.exports = { SPECIALTIES, CITIES, BADGES };
