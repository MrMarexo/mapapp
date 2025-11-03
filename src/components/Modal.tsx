import { ReactNode } from "react";
import { Button } from "./Button";
import { Portal } from "./Portal";
import {
  CheckCircleIcon,
  XCircleIcon,
  LoaderIcon,
  PackageIcon,
} from "lucide-react";

export interface Choice {
  id: string;
  text: string;
  description?: string;
  nextMissionKey?: string;
  consequence?: string;
  requiresItem?: string;
  givesItem?: string;
}

type ModalProps = {
  isOpen: boolean;
  close: () => void;
  children?: ReactNode;
};

type ModalWrapperProps = {
  isOpen: boolean;
  children?: ReactNode;
};

type SearchResultModalProps = {
  isOpen: boolean;
  type: "success" | "failure" | null;
  message: string;
  onClose: () => void;
};

export const ModalWrapper = ({ children, isOpen }: ModalWrapperProps) => {
  if (!isOpen) {
    return null;
  }

  return (
    <Portal wrapperId="portal-modal">
      <>
        <div className="fixed bottom-0 left-0 right-0 top-0 z-40 h-screen bg-map-blue opacity-60" />
        {children}
      </>
    </Portal>
  );
};

export const MissionModal = ({ children, isOpen, close }: ModalProps) => {
  return (
    <ModalWrapper isOpen={isOpen}>
      <div
        className={`fixed left-1/2 top-1/2 z-50 flex h-full sm:h-auto sm:max-h-[70vh] w-full sm:w-[400px] xl:w-[600px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-4 rounded sm:border sm:border-map-white bg-map-blue px-6 py-8`}
      >
        <div className="flex-1 overflow-y-auto w-full">{children}</div>
        <Button onClick={close}>Close x</Button>
      </div>
    </ModalWrapper>
  );
};

export const SearchResultModal = ({
  isOpen,
  type,
  message,
  onClose,
}: SearchResultModalProps) => {
  if (!isOpen || !type) {
    return null;
  }

  return (
    <ModalWrapper isOpen={isOpen}>
      <div
        className={`fixed left-1/2 top-1/2 z-50 flex w-80 -translate-x-1/2 -translate-y-1/2 transform items-center space-x-3 rounded-lg border p-4 transition-all duration-300 ${
          type === "success"
            ? "border-green-500 bg-map-blue"
            : "border-red-500 bg-map-blue"
        }`}
      >
        {type === "success" ? (
          <CheckCircleIcon className="w-8 h-8 text-green-400 flex-shrink-0" />
        ) : (
          <XCircleIcon className="w-8 h-8 text-red-400 flex-shrink-0" />
        )}
        <div className="flex-1">
          <p
            className={`text-sm font-medium ${
              type === "success" ? "text-green-200" : "text-red-200"
            }`}
          >
            {message}
          </p>
        </div>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-gray-200 transition-colors"
        >
          <XCircleIcon className="w-5 h-5" />
        </button>
      </div>
    </ModalWrapper>
  );
};

type ChoiceModalProps = {
  isOpen: boolean;
  choices: Choice[];
  onChoiceSelect: (choice: Choice) => void;
  title?: string;
};

export const ChoiceModal = ({
  isOpen,
  choices,
  onChoiceSelect,
  title = "Choose Your Path",
}: ChoiceModalProps) => {
  if (!isOpen || choices.length === 0) {
    return null;
  }

  return (
    <ModalWrapper isOpen={isOpen}>
      <div className="fixed left-1/2 top-1/2 z-50 flex h-full sm:h-auto sm:max-h-[70vh] w-full sm:w-full sm:max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-lg border border-map-white bg-map-blue p-6">
        <h3 className="text-xl font-semibold text-white">{title}</h3>
        <p className="text-sm text-map-white/80">
          Your choice will determine where the adventure leads next.
        </p>
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto">
          {choices.map((choice) => (
            <button
              key={choice.id}
              onClick={() => onChoiceSelect(choice)}
              className="rounded border border-map-white/30 bg-map-blue/50 p-4 text-left transition-all hover:border-map-green-200 hover:bg-map-blue/70"
            >
              <div className="font-semibold text-white">{choice.text}</div>
              {choice.description && (
                <div className="mt-2 text-sm text-map-white/70">
                  {choice.description}
                </div>
              )}
            </button>
          ))}
        </div>
      </div>
    </ModalWrapper>
  );
};

type ChoiceActionModalProps = {
  isOpen: boolean;
  message: string;
};

export const ChoiceActionModal = ({
  isOpen,
  message,
}: ChoiceActionModalProps) => {
  if (!isOpen) {
    return null;
  }

  return (
    <ModalWrapper isOpen={isOpen}>
      <div className="fixed left-1/2 top-1/2 z-50 flex w-80 -translate-x-1/2 -translate-y-1/2 transform items-center space-x-3 rounded-lg border border-blue-500 bg-map-blue p-4">
        <LoaderIcon className="w-6 h-6 text-blue-400 animate-spin flex-shrink-0" />
        <p className="text-sm font-medium text-blue-200">{message}</p>
      </div>
    </ModalWrapper>
  );
};

// Import Item type (shared from hooks)
import type { Item } from "../hooks/useMissionData";

type BackpackModalProps = {
  isOpen: boolean;
  items: Item[];
  onClose: () => void;
  onUseItem: (item: Item) => void;
};

export const BackpackModal = ({
  isOpen,
  items,
  onClose,
  onUseItem,
}: BackpackModalProps) => {
  if (!isOpen) {
    return null;
  }

  const usableItems = items.filter((item) => item.usage);
  const permanentItems = items.filter((item) => item.type === "permanent");
  const consumableItems = items.filter((item) => item.type === "consumable");

  return (
    <ModalWrapper isOpen={isOpen}>
      <div className="fixed left-1/2 top-1/2 z-50 flex h-full sm:h-auto sm:max-h-[80vh] w-full sm:w-[500px] xl:w-[600px] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-lg border border-map-white bg-map-blue p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-semibold text-white flex items-center gap-2">
            <PackageIcon className="w-6 h-6" />
            Backpack
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-200 transition-colors"
          >
            <XCircleIcon className="w-6 h-6" />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="flex-1 flex items-center justify-center py-8">
            <p className="text-map-white/60 text-center">
              Your backpack is empty. Complete missions to find items.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto space-y-4">
            {/* Usable Items Section */}
            {usableItems.length > 0 && (
              <div>
                <h3 className="text-lg font-semibold text-map-white mb-2">
                  Usable Items
                </h3>
                <div className="space-y-2">
                  {usableItems.map((item) => (
                    <div
                      key={item.id}
                      className="rounded border border-map-white/30 bg-map-blue/50 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          <div className="font-semibold text-white flex items-center gap-2">
                            {item.name}
                            {item.type === "consumable" && (
                              <span className="text-xs text-yellow-400 bg-yellow-900/30 px-2 py-0.5 rounded">
                                One-time use
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-map-white/70 mt-1">
                            {item.description}
                          </p>
                          {item.usage === "broadenSearch" && (
                            <p className="text-xs text-blue-300 mt-2">
                              +{item.usageData?.searchRadiusBonus}m search
                              radius
                            </p>
                          )}
                          {item.usage === "showClue" && (
                            <p className="text-xs text-yellow-300 mt-2">
                              Reveals an additional clue
                            </p>
                          )}
                        </div>
                        <button
                          onClick={() => onUseItem(item)}
                          className="rounded border border-map-green-200 bg-map-green-200/20 px-3 py-1.5 text-sm text-map-green-200 hover:bg-map-green-200/30 transition-colors whitespace-nowrap"
                        >
                          Use
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Other Items Section */}
            {permanentItems.filter((item) => !item.usage).length > 0 && (
              <div>
                <h3 className="text-lg font-semibold text-map-white mb-2">
                  Permanent Items
                </h3>
                <div className="space-y-2">
                  {permanentItems
                    .filter((item) => !item.usage)
                    .map((item) => (
                      <div
                        key={item.id}
                        className="rounded border border-map-white/30 bg-map-blue/50 p-4"
                      >
                        <div className="font-semibold text-white">
                          {item.name}
                        </div>
                        <p className="text-sm text-map-white/70 mt-1">
                          {item.description}
                        </p>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Non-usable Consumable Items */}
            {consumableItems.filter((item) => !item.usage).length > 0 && (
              <div>
                <h3 className="text-lg font-semibold text-map-white mb-2">
                  Items
                </h3>
                <div className="space-y-2">
                  {consumableItems
                    .filter((item) => !item.usage)
                    .map((item) => (
                      <div
                        key={item.id}
                        className="rounded border border-map-white/30 bg-map-blue/50 p-4"
                      >
                        <div className="font-semibold text-white">
                          {item.name}
                        </div>
                        <p className="text-sm text-map-white/70 mt-1">
                          {item.description}
                        </p>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </ModalWrapper>
  );
};
