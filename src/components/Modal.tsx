import { ReactNode } from "react";
import { Button } from "./Button";
import { Portal } from "./Portal";

type ModalProps = {
  isOpen: boolean;
  close: () => void;
  children?: ReactNode;
};

export const Modal = ({ children, isOpen, close }: ModalProps) => {
  if (!isOpen) {
    return null;
  }

  return (
    <Portal wrapperId="portal-modal">
      <>
        <div className="fixed bottom-0 left-0 right-0 top-0 z-40 h-screen bg-map-blue opacity-60" />

        <div
          className={`fixed left-1/2 top-1/2 z-50 flex w-96 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-4 rounded border border-map-white bg-map-blue px-6 py-8`}
        >
          {children}
          <Button onClick={close}>Close x</Button>
        </div>
      </>
    </Portal>
  );
};
