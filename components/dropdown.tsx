"use client";

import { useCallback, useState } from "react";
import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";

type Option = { value: string; label: string; disabled?: boolean };

// Radix reserves the empty string for placeholders. Filters also need a selectable reset.
const resetValue = "__reset_filter__";

export function Dropdown({
  id,
  label,
  name,
  value,
  onChange,
  options,
  required,
  disabled,
}: {
  id?: string;
  label: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  required?: boolean;
  disabled?: boolean;
}) {
  const [container, setContainer] = useState<HTMLDialogElement | null>(null);
  const triggerRef = useCallback((node: HTMLButtonElement | null) => {
    setContainer(node?.closest("dialog") ?? null);
  }, []);
  const current = options.find((option) => option.value === value);
  return (
    <Select.Root
      value={value || (required ? "" : resetValue)}
      onValueChange={(next) => onChange(next === resetValue ? "" : next)}
      required={required}
      disabled={disabled || !options.length}
      name={name}
    >
      <Select.Trigger
        ref={triggerRef}
        id={id}
        className="dropdown-trigger"
        aria-label={label}
      >
        <Select.Value placeholder={current?.label || "Выберите вариант"}>
          {current?.label}
        </Select.Value>
        <Select.Icon asChild>
          <ChevronDown size={15} aria-hidden="true" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal container={container}>
        <Select.Content
          position="popper"
          align="start"
          sideOffset={5}
          collisionPadding={8}
          className="dropdown-menu"
        >
          <Select.Viewport className="dropdown-options">
            {options
              .filter((option) => option.value || !required)
              .map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value || resetValue}
                  disabled={option.disabled}
                  className="dropdown-option"
                >
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check size={14} aria-hidden="true" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
