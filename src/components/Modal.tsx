import { ReactNode } from "react";
import { Button } from "./Button";
import { Portal } from "./Portal";
import { CheckCircleIcon, XCircleIcon } from "lucide-react";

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
