import React from 'react';
import { DatePicker as AntDatePicker, DatePickerProps } from 'antd';
import dayjs from '../../utils/dayjs';

// Wrapper component to ensure dayjs configuration and fix controlled input issues
const DatePicker: React.FC<DatePickerProps> & {
  RangePicker: typeof AntDatePicker.RangePicker;
} = (props) => {
  // Ensure controlled component by providing a default value of null instead of undefined
  const { value, ...restProps } = props;
  return <AntDatePicker value={value === undefined ? null : value} {...restProps} />;
};

// Add RangePicker
DatePicker.RangePicker = AntDatePicker.RangePicker;

export default DatePicker;