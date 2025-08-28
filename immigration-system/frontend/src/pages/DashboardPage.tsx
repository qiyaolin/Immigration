import React from 'react';
import { Layout, Menu, Button, Avatar, Dropdown, Space } from 'antd';
import { UserOutlined, LogoutOutlined, DashboardOutlined, TeamOutlined, FileTextOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/auth';
import type { MenuProps } from 'antd';

const { Header, Sider, Content } = Layout;

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const userMenuItems: MenuProps['items'] = [
    {
      key: 'profile',
      icon: <UserOutlined />,
      label: '个人信息'
    },
    {
      type: 'divider'
    },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: '退出登录',
      onClick: handleLogout
    }
  ];

  const sideMenuItems: MenuProps['items'] = [
    {
      key: 'dashboard',
      icon: <DashboardOutlined />,
      label: '仪表板'
    },
    {
      key: 'users',
      icon: <TeamOutlined />,
      label: '用户管理'
    },
    {
      key: 'cases',
      icon: <FileTextOutlined />,
      label: '案件管理'
    }
  ];

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Header style={{ 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'space-between',
        background: '#fff',
        padding: '0 24px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.06)'
      }}>
        <div style={{ 
          fontSize: '20px', 
          fontWeight: 'bold',
          color: '#667eea'
        }}>
          移民服务管理系统
        </div>
        
        <Space>
          <span style={{ color: '#666' }}>
            欢迎，{user?.email}
          </span>
          <Dropdown menu={{ items: userMenuItems }} placement="bottomRight">
            <Button type="text" style={{ display: 'flex', alignItems: 'center' }}>
              <Avatar icon={<UserOutlined />} />
            </Button>
          </Dropdown>
        </Space>
      </Header>

      <Layout>
        <Sider 
          width={250} 
          style={{ 
            background: '#fff',
            borderRight: '1px solid #f0f0f0'
          }}
        >
          <Menu
            mode="inline"
            defaultSelectedKeys={['dashboard']}
            items={sideMenuItems}
            style={{ 
              height: '100%', 
              borderRight: 0,
              paddingTop: '16px'
            }}
          />
        </Sider>

        <Content style={{ 
          margin: '24px',
          padding: '24px',
          background: '#fff',
          borderRadius: '8px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.06)'
        }}>
          <div style={{ 
            textAlign: 'center',
            padding: '48px 0'
          }}>
            <DashboardOutlined style={{ 
              fontSize: '72px', 
              color: '#667eea',
              marginBottom: '24px',
              display: 'block'
            }} />
            <h1 style={{ 
              fontSize: '32px',
              color: '#333',
              marginBottom: '16px'
            }}>
              欢迎使用移民服务管理系统
            </h1>
            <p style={{ 
              fontSize: '16px',
              color: '#666',
              maxWidth: '600px',
              margin: '0 auto'
            }}>
              系统正在开发中，更多功能即将上线。<br />
              当前用户角色：<strong>{user?.role === 'admin' ? '管理员' : 
                                        user?.role === 'manager' ? '经理' :
                                        user?.role === 'consultant' ? '顾问' :
                                        user?.role === 'document_processor' ? '文档处理员' : '客户'}</strong>
            </p>
          </div>
        </Content>
      </Layout>
    </Layout>
  );
};