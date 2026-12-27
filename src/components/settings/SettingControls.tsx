import React from "react";
import { Toggle } from "../ui/Toggle";
import { useSettingChange } from "../../hooks/useSettingChange";

export interface SettingToggleProps {
  settingKey: string;
  checked: boolean;
  setter: (val: boolean) => void;
  sideEffect?: (val: boolean) => void;
  disabled?: boolean;
}

export const SettingToggle: React.FC<SettingToggleProps> = ({
  settingKey,
  checked,
  setter,
  sideEffect,
  disabled,
}) => {
  const handleChange = useSettingChange<boolean>();
  return (
    <Toggle
      checked={checked}
      disabled={disabled}
      onChange={(val) => handleChange(settingKey, val, setter, sideEffect)}
    />
  );
};
