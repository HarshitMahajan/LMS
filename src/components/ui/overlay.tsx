"use client";

import type { ReactNode } from "react";
import { XClose } from "@untitledui/icons";
import { Dialog, Heading, Modal as AriaModal, ModalOverlay } from "react-aria-components";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { cx } from "@/utils/cx";

interface OverlayProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}

function Frame({ isOpen, onOpenChange, title, description, children, footer, side }: OverlayProps & { side: boolean }) {
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable
      className={cx("fixed inset-0 z-50 flex bg-overlay/60", side ? "justify-end" : "items-end justify-center p-4 sm:items-center")}
    >
      <AriaModal className={cx("flex w-full flex-col overflow-hidden bg-primary ring-1 ring-secondary", side ? "h-full max-w-md" : "max-h-[90dvh] max-w-lg rounded-2xl")}>
        <Dialog className="flex min-h-0 flex-1 flex-col outline-hidden">
          <div className="flex items-start justify-between gap-4 border-b border-secondary px-5 py-4">
            <div>
              <Heading slot="title" className="text-lg font-semibold text-primary">{title}</Heading>
              {description && <p className="mt-0.5 text-sm text-tertiary">{description}</p>}
            </div>
            <ButtonUtility icon={XClose} color="tertiary" tooltip="Close" onClick={() => onOpenChange(false)} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
          {footer && <div className="flex justify-end gap-3 border-t border-secondary px-5 py-4">{footer}</div>}
        </Dialog>
      </AriaModal>
    </ModalOverlay>
  );
}
export const Modal = (props: OverlayProps) => <Frame {...props} side={false} />;
export const Slideout = (props: OverlayProps) => <Frame {...props} side />;
