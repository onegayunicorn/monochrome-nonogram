import { fromTemplate } from './offline-ai.js';

const TEMPLATES = ['anatomy', 'lady', 'man', 'books', 'couple', 'cuffs', 'emblem', 'woman', 'person', 'bottle', 'bottle_top', 'muscle'];

const ADULT_PUZZLES = [
  { id: 'adult-anatomy', titleKey: 'adult.anatomyTitle', descriptionKey: 'adult.anatomyDescription', theme: '18+ Collection', difficulty: 'Intermediate', template: 'anatomy' },
  { id: 'adult-lady', titleKey: 'adult.ladyTitle', descriptionKey: 'adult.ladyDescription', theme: '18+ Collection', difficulty: 'Easy', template: 'lady' },
  { id: 'adult-man', titleKey: 'adult.manTitle', descriptionKey: 'adult.manDescription', theme: '18+ Collection', difficulty: 'Easy', template: 'man' },
  { id: 'adult-books', titleKey: 'adult.booksTitle', descriptionKey: 'adult.booksDescription', theme: '18+ Collection', difficulty: 'Beginner', template: 'books' },
  { id: 'adult-couple', titleKey: 'adult.coupleTitle', descriptionKey: 'adult.coupleDescription', theme: '18+ Collection', difficulty: 'Advanced', template: 'couple' },
  { id: 'adult-cuffs', titleKey: 'adult.cuffsTitle', descriptionKey: 'adult.cuffsDescription', theme: '18+ Collection', difficulty: 'Easy', template: 'cuffs' },
  { id: 'adult-emblem', titleKey: 'adult.emblemTitle', descriptionKey: 'adult.emblemDescription', theme: '18+ Collection', difficulty: 'Intermediate', template: 'emblem' },
  { id: 'adult-woman', titleKey: 'adult.womanTitle', descriptionKey: 'adult.womanDescription', theme: '18+ Collection', difficulty: 'Beginner', template: 'woman' },
  { id: 'adult-person', titleKey: 'adult.personTitle', descriptionKey: 'adult.personDescription', theme: '18+ Collection', difficulty: 'Advanced', template: 'person' }
];

export function createAdultContent(options) {
  const { getState, scheduleSave, t, showNotice } = options;
  function enabled() { return Boolean(getState().adultAccess?.enabled); }
  function hasConsent() { return Boolean(getState().adultAccess?.ageConfirmed && getState().adultAccess?.signedIn); }
  function list() {
    if (!hasConsent()) return [];
    return ADULT_PUZZLES.map((item) => ({ ...item, matrix: fromTemplate(item.template, 9, 9) }));
  }
  function requestAccess() {
    document.getElementById('authDialog')?.showModal();
  }
  function grant(profile) {
    getState().adultAccess = { signedIn: true, ageConfirmed: true, enabled: true, displayName: profile.displayName, email: profile.email, grantedAt: new Date().toISOString() };
    scheduleSave();
    showNotice(t('adult.accessGranted'), 'success');
  }
  function disable() {
    getState().adultAccess = { signedIn: false, ageConfirmed: false, enabled: false };
    scheduleSave();
    showNotice(t('adult.accessDisabled'), 'success');
  }
  function isRestrictedPuzzle(id) { return String(id).startsWith('adult-'); }
  return { enabled, hasConsent, list, requestAccess, grant, disable, isRestrictedPuzzle };
}