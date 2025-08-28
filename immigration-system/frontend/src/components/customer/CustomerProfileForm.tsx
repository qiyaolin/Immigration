import React from 'react';
import { Form, Input, DatePicker, Select, Row, Col, Button } from 'antd';
import { CustomerProfile } from '../../types/customer';

interface CustomerProfileFormProps {
  initialValues?: Partial<CustomerProfile>;
  onSubmit: (values: CustomerProfile) => void;
  loading?: boolean;
}

export const CustomerProfileForm: React.FC<CustomerProfileFormProps> = ({
  initialValues,
  onSubmit,
  loading = false
}) => {
  const [form] = Form.useForm();

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={initialValues}
      onFinish={onSubmit}
      size="large"
    >
      <Row gutter={16}>
        <Col span={12}>
          <Form.Item
            label="英文名"
            name="first_name"
            rules={[{ required: true, message: '请输入英文名' }]}
          >
            <Input placeholder="First Name" />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            label="英文姓"
            name="last_name"
            rules={[{ required: true, message: '请输入英文姓' }]}
          >
            <Input placeholder="Last Name" />
          </Form.Item>
        </Col>
      </Row>

      <Row gutter={16}>
        <Col span={12}>
          <Form.Item
            label="中文姓名"
            name="chinese_name"
          >
            <Input placeholder="中文姓名" />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            label="出生日期"
            name="date_of_birth"
            rules={[{ required: true, message: '请选择出生日期' }]}
          >
            <DatePicker style={{ width: '100%' }} placeholder="选择出生日期" />
          </Form.Item>
        </Col>
      </Row>

      <Row gutter={16}>
        <Col span={12}>
          <Form.Item
            label="手机号"
            name="phone"
            rules={[{ required: true, message: '请输入手机号' }]}
          >
            <Input placeholder="+1 (514) 123-4567" />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            label="微信号"
            name="wechat"
          >
            <Input placeholder="微信号" />
          </Form.Item>
        </Col>
      </Row>

      <Form.Item
        label="护照号码"
        name="passport_number"
      >
        <Input placeholder="护照号码" />
      </Form.Item>

      <Form.Item
        label="当前地址"
        name="current_address"
      >
        <Input.TextArea rows={3} placeholder="详细地址" />
      </Form.Item>

      <Row gutter={16}>
        <Col span={12}>
          <Form.Item
            label="首选语言"
            name="preferred_language"
            initialValue="zh-CN"
          >
            <Select>
              <Select.Option value="zh-CN">简体中文</Select.Option>
              <Select.Option value="zh-TW">繁體中文</Select.Option>
              <Select.Option value="en">English</Select.Option>
              <Select.Option value="fr">Français</Select.Option>
            </Select>
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            label="获客渠道"
            name="source_channel"
          >
            <Select placeholder="请选择获客渠道">
              <Select.Option value="wechat">微信</Select.Option>
              <Select.Option value="referral">朋友推荐</Select.Option>
              <Select.Option value="website">官网</Select.Option>
              <Select.Option value="exhibition">展会</Select.Option>
              <Select.Option value="other">其他</Select.Option>
            </Select>
          </Form.Item>
        </Col>
      </Row>

      <Form.Item style={{ marginTop: '32px' }}>
        <Button 
          type="primary" 
          htmlType="submit" 
          loading={loading}
          size="large"
          block
        >
          保存客户信息
        </Button>
      </Form.Item>
    </Form>
  );
};