import { TouchableOpacity, Text, ActivityIndicator, ViewStyle, TextStyle } from 'react-native';
import { ReactNode } from 'react';

interface ButtonProps {
  children: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Reusable button component with multiple variants
 */
export function Button({
  children,
  onPress,
  disabled = false,
  loading = false,
  variant = 'secondary',
  size = 'md',
  className = '',
}: ButtonProps) {
  const isDisabled = disabled || loading;

  const sizeClasses = {
    sm: 'px-3 py-2 min-h-[36px] min-w-[36px]',
    md: 'px-3 py-3 min-h-[44px] min-w-[44px]',
    lg: 'px-4 py-4 min-h-[52px] min-w-[52px]',
  };

  const variantClasses = {
    primary: isDisabled
      ? 'bg-map-green-200/50'
      : 'bg-map-green-200 active:bg-map-green-300',
    secondary: isDisabled
      ? 'bg-transparent opacity-50'
      : 'bg-transparent active:bg-map-green-200',
    outline: isDisabled
      ? 'bg-transparent border border-map-white/30 opacity-50'
      : 'bg-transparent border border-map-white/50 active:bg-map-green-200/20',
  };

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={0.7}
      className={`
        rounded-md items-center justify-center flex-row
        ${sizeClasses[size]}
        ${variantClasses[variant]}
        ${className}
      `}
    >
      {loading ? (
        <ActivityIndicator color="#f2e5d5" size="small" />
      ) : (
        children
      )}
    </TouchableOpacity>
  );
}

