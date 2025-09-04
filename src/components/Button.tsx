export const Button = ({
  children,
  onClick,
  styles,
  disabled = false,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  styles?: string;
  disabled?: boolean;
}) => {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`rounded-sm px-2 py-1 transition duration-300 ${
        disabled ? "opacity-50 cursor-not-allowed" : "hover:bg-map-green-200"
      } ${styles ? styles : ""}`}
    >
      {children}
    </button>
  );
};
