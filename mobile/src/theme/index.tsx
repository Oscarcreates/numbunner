import { createContext, useContext, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { palettes, type Palette } from "./tokens";

export * from "./tokens";

const ThemeContext = createContext<{ c: Palette; dark: boolean }>({ c: palettes.light, dark: false });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const dark = useColorScheme() === "dark";
  return <ThemeContext value={{ c: dark ? palettes.dark : palettes.light, dark }}>{children}</ThemeContext>;
}

/** Colours by job for the current light or dark mode. */
export const useTheme = () => useContext(ThemeContext);
