// Liens affiliés : pour certaines habitudes, un ou deux produits utiles (livre, matériel…).
// Le lien ouvre une recherche Amazon avec votre identifiant partenaire : une petite commission
// sur l'achat, sans surcoût pour la personne. Remplacez les identifiants ci-dessous par les vôtres
// (programme Partenaires Amazon : un identifiant par boutique).
import { lang } from './i18n.js';

export const TAGS = { fr: 'momentum0c-21', es: 'momentum0c-21', com: 'momentum0c-20' };

/** Boutique selon la langue : fr et ar → amazon.fr, es → amazon.es, en → amazon.com. */
function shop() {
  const l = lang();
  if (l === 'es') return { host: 'www.amazon.es', tag: TAGS.es };
  if (l === 'en') return { host: 'www.amazon.com', tag: TAGS.com };
  return { host: 'www.amazon.fr', tag: TAGS.fr };
}

export function amazonSearch(query) {
  const { host, tag } = shop();
  return `https://${host}/s?k=${encodeURIComponent(query)}&tag=${encodeURIComponent(tag)}`;
}

// Par modèle d'habitude : libellé et requête dans chaque langue (l'arabe cherche sur amazon.fr, en français).
const L = {
  water: [{ fr: 'Gourde 1 litre', en: '1 litre water bottle', es: 'Botella de agua 1 litro', ar: 'قنينة ماء 1 لتر' }],
  walk: [{ fr: 'Chaussures de marche', en: 'Walking shoes', es: 'Zapatillas para caminar', ar: 'حذاء مشي' }],
  sport: [{ fr: 'Tapis de sport', en: 'Exercise mat', es: 'Esterilla deportiva', ar: 'سجادة رياضة' }, { fr: 'Élastiques de musculation', en: 'Resistance bands', es: 'Bandas elásticas', ar: 'أحزمة مقاومة' }],
  stretch: [{ fr: 'Tapis de yoga', en: 'Yoga mat', es: 'Esterilla de yoga', ar: 'سجادة يوغا' }],
  sleep: [{ fr: 'Masque de nuit', en: 'Sleep mask', es: 'Antifaz para dormir', ar: 'قناع نوم' }, { fr: 'Réveil lumineux', en: 'Sunrise alarm clock', es: 'Despertador de luz', ar: 'منبه ضوئي' }],
  fruits: [{ fr: 'Blender smoothie', en: 'Smoothie blender', es: 'Batidora de vaso', ar: 'خلاط سموذي' }],
  meds: [{ fr: 'Pilulier semainier', en: 'Weekly pill organizer', es: 'Pastillero semanal', ar: 'منظم أدوية أسبوعي' }],
  nosugar: [{ fr: 'Livre : Zéro sucre', en: 'Book: quit sugar', es: 'Libro: dejar el azúcar', ar: 'كتاب الإقلاع عن السكر' }],
  nosmoke: [{ fr: 'Livre : Arrêter de fumer (Allen Carr)', en: 'Book: Easy Way to Stop Smoking', es: 'Libro: Es fácil dejar de fumar', ar: 'كتاب الإقلاع عن التدخين' }],
  meditate: [{ fr: 'Coussin de méditation', en: 'Meditation cushion', es: 'Cojín de meditación', ar: 'وسادة تأمل' }],
  journal: [{ fr: 'Carnet de journal', en: 'Journal notebook', es: 'Cuaderno de diario', ar: 'دفتر يوميات' }],
  gratitude: [{ fr: 'Carnet de gratitude', en: 'Gratitude journal', es: 'Diario de gratitud', ar: 'دفتر امتنان' }],
  read: [{ fr: 'Liseuse Kindle', en: 'Kindle e-reader', es: 'Kindle', ar: 'قارئ كيندل' }, { fr: 'Lampe de lecture', en: 'Reading lamp', es: 'Lámpara de lectura', ar: 'مصباح قراءة' }],
  language: [{ fr: 'Méthode de langue Assimil', en: 'Language learning book', es: 'Libro para aprender idiomas', ar: 'كتاب تعلم لغة' }],
  instrument: [{ fr: 'Métronome', en: 'Metronome', es: 'Metrónomo', ar: 'ميترونوم' }],
  deepwork: [{ fr: 'Casque anti-bruit', en: 'Noise-cancelling headphones', es: 'Auriculares con cancelación de ruido', ar: 'سماعات عازلة للضوضاء' }, { fr: 'Livre : Deep Work', en: 'Book: Deep Work', es: 'Libro: Céntrate (Deep Work)', ar: 'كتاب Deep Work' }],
  plan: [{ fr: 'Agenda planner', en: 'Daily planner', es: 'Agenda planificador', ar: 'مفكرة تخطيط' }],
  budget: [{ fr: 'Livre : budget personnel', en: 'Book: personal budgeting', es: 'Libro: finanzas personales', ar: 'كتاب التدبير المالي' }],
  tidy: [{ fr: 'Livre : La magie du rangement', en: 'Book: The Life-Changing Magic of Tidying Up', es: 'Libro: La magia del orden', ar: 'كتاب سحر الترتيب' }],
  cook: [{ fr: 'Livre de cuisine simple', en: 'Easy cookbook', es: 'Libro de cocina fácil', ar: 'كتاب طبخ سهل' }],
  plants: [{ fr: 'Arrosoir d’intérieur', en: 'Indoor watering can', es: 'Regadera de interior', ar: 'مرش نباتات داخلي' }],
  write: [{ fr: 'Clavier mécanique', en: 'Mechanical keyboard', es: 'Teclado mecánico', ar: 'لوحة مفاتيح ميكانيكية' }],
  draw: [{ fr: 'Carnet de croquis', en: 'Sketchbook', es: 'Cuaderno de bocetos', ar: 'دفتر رسم' }],
  photo: [{ fr: 'Trépied smartphone', en: 'Phone tripod', es: 'Trípode para móvil', ar: 'حامل هاتف ثلاثي' }],
  noscreen: [{ fr: 'Réveil sans téléphone', en: 'Alarm clock (no phone)', es: 'Despertador clásico', ar: 'منبه تقليدي' }],
};

/** Liens d'une habitude créée à partir d'un modèle : [{ label, url }], dans la langue courante. */
export function linksFor(key) {
  const l = lang();
  return (L[key] || []).map((x) => ({ label: x[l] || x.en, url: amazonSearch(l === 'ar' ? x.fr : (x[l] || x.en)) }));
}
