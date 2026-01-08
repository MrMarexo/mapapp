import { View, Text, TouchableOpacity } from 'react-native';
import { CheckCircle, XCircle, X } from 'lucide-react-native';
import { ModalWrapper } from './ModalWrapper';

interface SearchResultModalProps {
  isOpen: boolean;
  type: 'success' | 'failure' | null;
  message: string;
  onClose: () => void;
}

/**
 * Modal for displaying search results (success/failure)
 */
export function SearchResultModal({
  isOpen,
  type,
  message,
  onClose,
}: SearchResultModalProps) {
  if (!isOpen || !type) return null;

  const isSuccess = type === 'success';

  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose} dismissible>
      <View
        className={`
          mx-4 p-4 rounded-lg border flex-row items-center
          ${isSuccess ? 'border-green-500 bg-map-blue' : 'border-red-500 bg-map-blue'}
        `}
        style={{ maxWidth: 320 }}
      >
        {/* Icon */}
        {isSuccess ? (
          <CheckCircle size={32} color="#4ade80" />
        ) : (
          <XCircle size={32} color="#f87171" />
        )}

        {/* Message */}
        <Text
          className={`flex-1 mx-3 text-sm ${
            isSuccess ? 'text-green-200' : 'text-red-200'
          }`}
        >
          {message}
        </Text>

        {/* Close button */}
        <TouchableOpacity onPress={onClose} hitSlop={8}>
          <X size={20} color="#9ca3af" />
        </TouchableOpacity>
      </View>
    </ModalWrapper>
  );
}

