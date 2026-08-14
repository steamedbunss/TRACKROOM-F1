import { useContext } from "react";
import { CustomizationContext } from "./CustomizationContextValue";

//useCustomization gives components safe access to the shared customization state
export function useCustomization() {
  //Read the nearest provider value from React context
  const context = useContext(CustomizationContext);

  //Throw a clear error when the hook is used outside its required provider
  if (!context) throw new Error("useCustomization must be used inside CustomizationProvider");

  //Return the settings and updater functions to the calling component
  return context;
}
