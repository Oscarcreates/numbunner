// Web preview only: the browser's own storage.
export const secureStorage = {
  getItem: async (k: string) => (typeof localStorage === "undefined" ? null : localStorage.getItem(k)),
  setItem: async (k: string, v: string) => localStorage.setItem(k, v),
  removeItem: async (k: string) => localStorage.removeItem(k),
};
