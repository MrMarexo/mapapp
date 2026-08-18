import { View, Text, ActivityIndicator } from 'react-native';
import { ModalWrapper } from './ModalWrapper';

interface ChoiceActionModalProps {
  isOpen: boolean;
  message: string;
}

/**
 * Modal showing loading state after making a choice
 */
export function ChoiceActionModal({ isOpen, message }: ChoiceActionModalProps) {
  if (!isOpen) return null;

  return (
    <ModalWrapper isOpen={isOpen} center>
      <View className="mx-4 p-4 rounded-lg border border-blue-500 bg-map-blue flex-row items-center">
        <ActivityIndicator color="#60a5fa" size="small" />
        <Text className="ml-3 text-sm font-medium text-blue-200">{message}</Text>
      </View>
    </ModalWrapper>
  );
}

