import * as Application from "expo-application";
import Constants from "expo-constants";

export const CURRENT_APP_VERSION = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? "1.0.0";
