export const Button = ({
  children,
  onClick,
  styles,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  styles?: string;
}) => {
  return (
    <button
      onClick={onClick}
      className={`rounded-sm px-2 py-1 transition duration-300 hover:bg-map-green-200 ${
        styles ? styles : ""
      }`}
    >
      {children}
    </button>
  );
};
