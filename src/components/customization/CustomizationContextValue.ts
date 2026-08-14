import { createContext } from "react";
import type { CustomizationContextValue } from "./CustomizationTypes";

//CustomizationContext makes cursor and sidebar settings available across the site
//The null default helps detect components that are outside the provider
export const CustomizationContext = createContext<CustomizationContextValue | null>(null);
