// Чи це телефон або планшет: головний вказівник — палець. Усе полегшене для них стоїть за цією умовою, тож на комп'ютері шейдери й картинка лишаються ті самі.
export const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
