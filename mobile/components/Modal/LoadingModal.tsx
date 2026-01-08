import { View, Text, ActivityIndicator } from 'react-native';
import { ModalWrapper } from './ModalWrapper';

interface LoadingModalProps {
  isOpen: boolean;
  message: string;
}

/**
 * Modal for displaying loading states
 */
export function LoadingModal({ isOpen, message }: LoadingModalProps) {
  if (!isOpen) return null;

  return (
    <ModalWrapper isOpen={isOpen}>
      <View className="mx-4 p-4 rounded-lg border border-blue-500 bg-map-blue flex-row items-center w-64">
        <ActivityIndicator color="#60a5fa" size="small" />
        <Text className="ml-3 text-sm font-medium text-blue-200 flex-1">
          {message}
        </Text>
      </View>
    </ModalWrapper>
  );
}

